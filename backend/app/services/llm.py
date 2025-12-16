"""
LLM 服务 - Ollama 调用
"""
import httpx
from typing import AsyncGenerator, List, Dict, Any
import json

# Ollama 配置
OLLAMA_URL = "http://localhost:11434/api/chat"
MODEL_NAME = "qwen2.5:7b-instruct"  # 适合 6GB 显存


# 模型参数配置
OPTIONS = {
    "num_ctx": 4096,
    "temperature": 0.7,
    "top_k": 40
}

async def chat_stream(
    messages: List[Dict[str, Any]],
    model: str = MODEL_NAME
) -> AsyncGenerator[str, None]:
    """
    流式调用 Ollama API
    """
    # 构建请求体
    payload = {
        "model": model,
        "messages": messages,
        "stream": True,
        "options": OPTIONS
    }
    
    async with httpx.AsyncClient(timeout=120.0) as client:
        async with client.stream("POST", OLLAMA_URL, json=payload) as response:
            response.raise_for_status()
            
            async for line in response.aiter_lines():
                if not line:
                    continue
                    
                try:
                    data = json.loads(line)
                    if "message" in data and "content" in data["message"]:
                        yield data["message"]["content"]
                except json.JSONDecodeError:
                    continue


async def chat_complete(
    messages: List[Dict[str, Any]],
    model: str = MODEL_NAME
) -> str:
    """
    非流式调用 Ollama API
    
    Returns:
        str: 完整响应文本
    """
    full_response = ""
    async for chunk in chat_stream(messages, model):
        full_response += chunk
    return full_response
