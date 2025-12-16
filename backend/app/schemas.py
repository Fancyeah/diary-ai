"""
Pydantic 数据模型 - 请求和响应
"""
from datetime import datetime
from typing import List, Optional
from pydantic import BaseModel


# ===== 消息相关 =====
class MessageBase(BaseModel):
    role: str
    content: str


class MessageCreate(MessageBase):
    pass


class MessageResponse(MessageBase):
    id: int
    created_at: datetime

    class Config:
        from_attributes = True


# ===== 对话相关 =====
class ChatRequest(BaseModel):
    """对话请求"""
    message: Optional[str] = None  # 仅作向后兼容
    messages: Optional[List[MessageCreate]] = None # 推荐使用此字段
    conversation_id: Optional[str] = None


class ConversationCreate(BaseModel):
    """创建对话请求"""
    title: Optional[str] = None


class ConversationResponse(BaseModel):
    """对话响应"""
    id: str
    title: Optional[str]
    created_at: datetime
    updated_at: datetime
    messages: List[MessageResponse] = []

    class Config:
        from_attributes = True


class ConversationListItem(BaseModel):
    """对话列表项"""
    id: str
    title: Optional[str]
    created_at: datetime
    preview: Optional[str] = None  # 第一条消息预览

    class Config:
        from_attributes = True


# ===== 保存对话 =====
class SaveConversationRequest(BaseModel):
    """保存对话请求"""
    conversation_id: str
    user_id: str  # 用户ID
    title: Optional[str] = None
    messages: List[MessageCreate]

