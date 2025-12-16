"""
对话 API 路由 - 流式响应
"""
from fastapi import APIRouter, HTTPException
from fastapi.responses import StreamingResponse
from typing import Optional
import json

from app.schemas import ChatRequest
from app.services.llm import chat_stream

router = APIRouter()


@router.post("/chat")
async def chat(request: ChatRequest):
    """
    对话接口 - SSE 流式响应
    
    发送消息并获取 AI 的流式响应
    """
    # 构建消息历史
    messages = request.messages
    if not messages and request.message:
        messages = [{"role": "user", "content": request.message}]
    
    if not messages:
        raise HTTPException(status_code=400, detail="No messages provided")
    
    # 转换为字典列表
    messages_dict = [m.model_dump() if hasattr(m, "model_dump") else m.dict() for m in messages]
    
    async def event_generator():
        """SSE 事件生成器"""
        try:
            async for chunk in chat_stream(messages_dict):
                # SSE 格式
                data = json.dumps({"content": chunk}, ensure_ascii=False)
                yield f"data: {data}\n\n"
            
            # 发送完成信号
            yield f"data: {json.dumps({'done': True})}\n\n"
            
        except Exception as e:
            error_data = json.dumps({"error": str(e)}, ensure_ascii=False)
            yield f"data: {error_data}\n\n"
    
    return StreamingResponse(
        event_generator(),
        media_type="text/event-stream",
        headers={
            "Cache-Control": "no-cache",
            "Connection": "keep-alive",
            "X-Accel-Buffering": "no"  # 禁用 nginx 缓冲
        }
    )


@router.post("/chat/complete")
async def chat_complete_endpoint(request: ChatRequest):
    """
    对话接口 - 非流式响应（用于测试）
    """
    from app.services.llm import chat_complete
    
    messages = [{"role": "user", "content": request.message}]
    
    try:
        response = await chat_complete(messages)
        return {"content": response}
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))
