"""
微博RAG检索系统测试脚本
交互式测试：选择用户 -> 构建/加载索引 -> 输入查询 -> 查看结果
默认使用ChromaDB持久化，索引构建后下次直接加载
"""
import os
import sys

project_root = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, project_root)

from rag_demo.rag_system import WeiboRAG


def print_results(results, query):
    """格式化打印检索结果"""
    print(f"\n{'='*60}")
    print(f"查询: {query}")
    print(f"找到 {len(results)} 条相关微博:")
    print('='*60)
    
    for i, result in enumerate(results, 1):
        score = result['score']
        text = result['text']
        meta = result['metadata']
        
        print(f"\n[{i}] 相似度: {score:.4f}")
        print(f"    时间: {meta.get('created_at', 'N/A')}")
        print(f"    位置: {meta.get('location', '') or '无'}")
        print(f"    话题: {meta.get('topics', '') or '无'}")
        print(f"    互动: 👍{meta.get('attitudes_count', 0)} 💬{meta.get('comments_count', 0)} 🔄{meta.get('reposts_count', 0)}")
        print(f"    内容: {text[:200]}{'...' if len(text) > 200 else ''}")
        print('-'*60)


def main():
    data_dir = os.path.join(project_root, "weibo_data")
    
    print("="*60)
    print("       微博RAG检索系统 (ChromaDB持久化)")
    print("="*60)
    
    # 初始化RAG系统（默认使用ChromaDB）
    print("\n正在初始化RAG系统...")
    rag = WeiboRAG(data_dir, use_chroma=True)
    
    users = rag.list_users()
    cached_users = rag.list_cached_users()
    
    if not users:
        print("错误: 未找到任何用户数据!")
        return
    
    while True:
        print("\n可用用户:")
        for i, user in enumerate(users, 1):
            cached = " [已缓存]" if user in cached_users else ""
            current = " (当前)" if user == rag.current_user else ""
            print(f"  {i}. {user}{cached}{current}")
        print("  0. 退出")
        print("  r. 强制重建当前用户索引")
        
        try:
            choice = input("\n请选择用户编号: ").strip().lower()
            
            if choice == '0':
                print("再见!")
                break
            
            if choice == 'r':
                if rag.current_user:
                    rag.load_user(rag.current_user, force_rebuild=True)
                    print("索引已重建！")
                else:
                    print("请先选择用户")
                continue
            
            user_idx = int(choice) - 1
            if 0 <= user_idx < len(users):
                selected_user = users[user_idx]
                rag.load_user(selected_user)
                
                # 更新缓存列表
                cached_users = rag.list_cached_users()
                
                print(f"\n已加载用户 [{selected_user}]，可以开始检索！")
                print("输入 'q' 返回用户选择，'exit' 退出程序")
                
                while True:
                    query = input("\n请输入查询内容: ").strip()
                    if query.lower() == 'q':
                        break
                    if query.lower() == 'exit':
                        print("再见!")
                        return
                    if not query:
                        continue
                    
                    results = rag.search(query, top_k=10)
                    print_results(results, query)
            else:
                print("无效选择")
        except ValueError:
            print("请输入有效数字")
        except KeyboardInterrupt:
            print("\n再见!")
            break


if __name__ == "__main__":
    main()
