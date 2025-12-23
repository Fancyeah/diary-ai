"""
微博数据RAG检索系统
纯检索模式，不依赖大模型
支持FAISS内存索引和ChromaDB持久化索引
"""
import json
import os
from pathlib import Path
from typing import List, Dict, Optional
import numpy as np
from sentence_transformers import SentenceTransformer

# 可选导入
try:
    import faiss
    FAISS_AVAILABLE = True
except ImportError:
    FAISS_AVAILABLE = False

try:
    import chromadb
    from chromadb.config import Settings
    CHROMA_AVAILABLE = True
except ImportError:
    CHROMA_AVAILABLE = False


class WeiboDocument:
    """微博文档类"""
    def __init__(self, text: str, metadata: Dict, doc_id: str = None):
        self.text = text
        self.metadata = metadata
        self.doc_id = doc_id or str(hash(text))
    
    def __repr__(self):
        return f"WeiboDocument(text='{self.text[:50]}...', date={self.metadata.get('created_at', 'N/A')})"


class WeiboDataLoader:
    """微博数据加载器"""
    
    def __init__(self, data_dir: str):
        self.data_dir = Path(data_dir)
    
    def list_users(self) -> List[str]:
        """列出所有可用用户"""
        users = []
        for item in self.data_dir.iterdir():
            if item.is_dir() and not item.name.startswith('.'):
                json_files = list(item.glob("*.json"))
                if json_files:
                    users.append(item.name)
        return sorted(users)
    
    def load_user(self, username: str) -> List[WeiboDocument]:
        """加载指定用户的微博数据"""
        user_dir = self.data_dir / username
        if not user_dir.exists():
            raise ValueError(f"用户目录不存在: {username}")
        
        json_files = list(user_dir.glob("*.json"))
        if not json_files:
            raise ValueError(f"用户目录下没有JSON文件: {username}")
        
        documents = []
        for json_file in json_files:
            with open(json_file, 'r', encoding='utf-8') as f:
                data = json.load(f)
            
            user_info = data.get('user', {})
            screen_name = user_info.get('screen_name', username)
            
            weibo_list = data.get('weibo', [])
            for idx, weibo in enumerate(weibo_list):
                text = weibo.get('text', '').strip()
                if not text:
                    continue
                
                metadata = {
                    'user_id': str(weibo.get('user_id', '')),
                    'screen_name': weibo.get('screen_name', screen_name),
                    'created_at': weibo.get('created_at', ''),
                    'location': weibo.get('location', ''),
                    'topics': weibo.get('topics', ''),
                    'attitudes_count': weibo.get('attitudes_count', 0),
                    'comments_count': weibo.get('comments_count', 0),
                    'reposts_count': weibo.get('reposts_count', 0),
                    'source': weibo.get('source', ''),
                }
                
                doc_id = f"{username}_{weibo.get('id', idx)}"
                documents.append(WeiboDocument(text=text, metadata=metadata, doc_id=doc_id))
        
        return documents


class BGEEmbedder:
    """BGE嵌入模型封装"""
    
    def __init__(self, model_name: str = "BAAI/bge-base-zh-v1.5"):
        print(f"Loading embedding model: {model_name}...")
        self.model = SentenceTransformer(model_name)
        self.model_name = model_name
        self.dimension = self.model.get_sentence_embedding_dimension()
        print(f"Model loaded. Dimension: {self.dimension}")
    
    def encode(self, texts: List[str], batch_size: int = 32, show_progress: bool = True) -> np.ndarray:
        embeddings = self.model.encode(
            texts, 
            batch_size=batch_size,
            show_progress_bar=show_progress,
            normalize_embeddings=True
        )
        return embeddings
    
    def encode_query(self, query: str) -> np.ndarray:
        query_with_prefix = f"{query}"
        embedding = self.model.encode(query_with_prefix, normalize_embeddings=True)
        return embedding


class FAISSRetriever:
    """FAISS内存检索器（不持久化）"""
    
    def __init__(self, embedder: BGEEmbedder):
        self.embedder = embedder
        self.index: Optional[object] = None
        self.documents: List[WeiboDocument] = []
    
    def build_index(self, documents: List[WeiboDocument]):
        if not FAISS_AVAILABLE:
            raise ImportError("FAISS未安装，请运行: pip install faiss-cpu")
        
        self.documents = documents
        print(f"Building FAISS index for {len(documents)} documents...")
        
        texts = [doc.text for doc in documents]
        embeddings = self.embedder.encode(texts)
        
        self.index = faiss.IndexFlatIP(embeddings.shape[1])
        self.index.add(embeddings.astype(np.float32))
        
        print(f"FAISS index built. Total vectors: {self.index.ntotal}")
    
    def search(self, query: str, top_k: int = 5) -> List[Dict]:
        if self.index is None:
            raise ValueError("索引未构建")
        
        query_embedding = self.embedder.encode_query(query)
        query_embedding = query_embedding.reshape(1, -1).astype(np.float32)
        
        scores, indices = self.index.search(query_embedding, min(top_k, len(self.documents)))
        
        results = []
        for score, idx in zip(scores[0], indices[0]):
            if idx < 0:
                continue
            doc = self.documents[idx]
            results.append({
                'text': doc.text,
                'score': float(score),
                'metadata': doc.metadata
            })
        return results


class ChromaRetriever:
    """ChromaDB持久化检索器"""
    
    def __init__(self, embedder: BGEEmbedder, persist_dir: str = "./chroma_db"):
        if not CHROMA_AVAILABLE:
            raise ImportError("ChromaDB未安装，请运行: pip install chromadb")
        
        self.embedder = embedder
        self.persist_dir = Path(persist_dir)
        self.persist_dir.mkdir(parents=True, exist_ok=True)
        
        # 创建持久化客户端
        self.client = chromadb.PersistentClient(path=str(self.persist_dir))
        self.collection = None
        self.current_user = None
    
    def _get_collection_name(self, username: str) -> str:
        """生成集合名称"""
        return f"weibo_{username}"
    
    def load_or_build_index(self, documents: List[WeiboDocument], username: str, force_rebuild: bool = False):
        """加载已有索引或构建新索引"""
        collection_name = self._get_collection_name(username)
        
        # 检查是否已有集合
        existing_collections = [c.name for c in self.client.list_collections()]
        
        if collection_name in existing_collections and not force_rebuild:
            print(f"Loading existing index for user [{username}]...")
            self.collection = self.client.get_collection(name=collection_name)
            self.current_user = username
            print(f"Loaded {self.collection.count()} documents from cache.")
            return
        
        # 删除旧集合（如果存在）
        if collection_name in existing_collections:
            self.client.delete_collection(name=collection_name)
        
        # 创建新集合
        print(f"Building ChromaDB index for {len(documents)} documents...")
        self.collection = self.client.create_collection(
            name=collection_name,
            metadata={"hnsw:space": "cosine"}
        )
        
        # 批量添加文档
        texts = [doc.text for doc in documents]
        ids = [doc.doc_id for doc in documents]
        
        # ChromaDB元数据要求值为str/int/float/bool
        metadatas = []
        for doc in documents:
            meta = {}
            for k, v in doc.metadata.items():
                if v is None:
                    meta[k] = ""
                elif isinstance(v, (str, int, float, bool)):
                    meta[k] = v
                else:
                    meta[k] = str(v)
            metadatas.append(meta)
        
        # 编码嵌入
        print("Encoding documents...")
        embeddings = self.embedder.encode(texts)
        
        # 分批添加（ChromaDB限制单次添加数量）
        batch_size = 1000
        for i in range(0, len(documents), batch_size):
            end = min(i + batch_size, len(documents))
            self.collection.add(
                ids=ids[i:end],
                embeddings=embeddings[i:end].tolist(),
                documents=texts[i:end],
                metadatas=metadatas[i:end]
            )
        
        self.current_user = username
        print(f"ChromaDB index built and persisted. Total: {self.collection.count()} documents.")
    
    def search(self, query: str, top_k: int = 5) -> List[Dict]:
        if self.collection is None:
            raise ValueError("索引未加载")
        
        query_embedding = self.embedder.encode_query(query)
        
        results = self.collection.query(
            query_embeddings=[query_embedding.tolist()],
            n_results=top_k
        )
        
        output = []
        if results['documents'] and results['documents'][0]:
            for i, text in enumerate(results['documents'][0]):
                score = 1 - results['distances'][0][i]  # cosine distance -> similarity
                metadata = results['metadatas'][0][i] if results['metadatas'] else {}
                output.append({
                    'text': text,
                    'score': score,
                    'metadata': metadata
                })
        return output
    
    def list_cached_users(self) -> List[str]:
        """列出已缓存的用户"""
        collections = self.client.list_collections()
        users = []
        for c in collections:
            if c.name.startswith("weibo_"):
                users.append(c.name[6:])  # 去掉 "weibo_" 前缀
        return users


class WeiboRAG:
    """微博RAG系统 - 入口类"""
    
    def __init__(self, data_dir: str, model_name: str = "BAAI/bge-base-zh-v1.5", 
                 use_chroma: bool = True, persist_dir: str = None):
        """
        初始化RAG系统
        
        Args:
            data_dir: 微博数据目录
            model_name: BGE模型名称
            use_chroma: 是否使用ChromaDB持久化（True）或FAISS内存索引（False）
            persist_dir: ChromaDB持久化目录，默认为data_dir下的chroma_db
        """
        self.data_loader = WeiboDataLoader(data_dir)
        self.embedder = BGEEmbedder(model_name)
        
        self.use_chroma = use_chroma
        if use_chroma:
            persist_path = persist_dir or str(Path(data_dir) / "chroma_db")
            self.retriever = ChromaRetriever(self.embedder, persist_path)
        else:
            self.retriever = FAISSRetriever(self.embedder)
        
        self.current_user: Optional[str] = None
    
    def list_users(self) -> List[str]:
        """列出可用用户"""
        return self.data_loader.list_users()
    
    def list_cached_users(self) -> List[str]:
        """列出已缓存索引的用户（仅ChromaDB模式）"""
        if self.use_chroma:
            return self.retriever.list_cached_users()
        return []
    
    def load_user(self, username: str, force_rebuild: bool = False):
        """加载用户数据并构建/加载索引"""
        print(f"\n正在处理用户 [{username}] 的数据...")
        documents = self.data_loader.load_user(username)
        print(f"文件中共 {len(documents)} 条微博")
        
        if self.use_chroma:
            self.retriever.load_or_build_index(documents, username, force_rebuild)
        else:
            self.retriever.build_index(documents)
        
        self.current_user = username
    
    def search(self, query: str, top_k: int = 5) -> List[Dict]:
        """检索相关微博"""
        if self.current_user is None:
            raise ValueError("请先使用load_user()加载用户数据")
        return self.retriever.search(query, top_k)
