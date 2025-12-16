"""
记忆（对话记录）API 路由
"""
from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session
from typing import List
from datetime import datetime
import uuid

from app.db.database import get_db
from app.db.models import Conversation, Message
from app.schemas import (
    ConversationResponse,
    ConversationListItem,
    SaveConversationRequest,
    MessageCreate
)

router = APIRouter()


@router.get("/memories", response_model=List[ConversationListItem])
def list_memories(user_id: str, db: Session = Depends(get_db)):
    """
    获取指定用户的所有对话记录
    """
    conversations = db.query(Conversation).filter(
        Conversation.user_id == user_id
    ).order_by(
        Conversation.created_at.desc()
    ).all()
    
    result = []
    for conv in conversations:
        # 获取预览（第一条用户消息）
        first_msg = db.query(Message).filter(
            Message.conversation_id == conv.id,
            Message.role == "user"
        ).first()
        
        preview = first_msg.content[:50] if first_msg else None
        
        result.append(ConversationListItem(
            id=conv.id,
            title=conv.title,
            created_at=conv.created_at,
            preview=preview
        ))
    
    return result


@router.get("/memories/{conversation_id}", response_model=ConversationResponse)
def get_memory(conversation_id: str, db: Session = Depends(get_db)):
    """
    获取单个对话记录的详情
    """
    conversation = db.query(Conversation).filter(
        Conversation.id == conversation_id
    ).first()
    
    if not conversation:
        raise HTTPException(status_code=404, detail="对话记录不存在")
    
    return conversation


@router.post("/memories", response_model=ConversationResponse)
def save_memory(request: SaveConversationRequest, db: Session = Depends(get_db)):
    """
    保存对话记录
    """
    # 检查是否已存在
    existing = db.query(Conversation).filter(
        Conversation.id == request.conversation_id
    ).first()
    
    if existing:
        # 更新现有对话
        if request.title:
            existing.title = request.title
        existing.updated_at = datetime.now()
        
        # 删除旧消息并添加新消息
        db.query(Message).filter(
            Message.conversation_id == request.conversation_id
        ).delete()
        
        for msg in request.messages:
            new_msg = Message(
                conversation_id=request.conversation_id,
                role=msg.role,
                content=msg.content
            )
            db.add(new_msg)
        
        db.commit()
        db.refresh(existing)
        return existing
    
    else:
        # 创建新对话
        # 自动生成标题
        title = request.title
        if not title and request.messages:
            first_user_msg = next(
                (m for m in request.messages if m.role == "user"), 
                None
            )
            if first_user_msg:
                title = first_user_msg.content[:20]
                if len(first_user_msg.content) > 20:
                    title += "..."
        
        conversation = Conversation(
            id=request.conversation_id,
            user_id=request.user_id,
            title=title
        )
        db.add(conversation)
        
        # 添加消息
        for msg in request.messages:
            new_msg = Message(
                conversation_id=request.conversation_id,
                role=msg.role,
                content=msg.content
            )
            db.add(new_msg)
        
        db.commit()
        db.refresh(conversation)
        return conversation


@router.delete("/memories/{conversation_id}")
def delete_memory(conversation_id: str, db: Session = Depends(get_db)):
    """
    删除对话记录
    """
    conversation = db.query(Conversation).filter(
        Conversation.id == conversation_id
    ).first()
    
    if not conversation:
        raise HTTPException(status_code=404, detail="对话记录不存在")
    
    db.delete(conversation)
    db.commit()
    
    return {"message": "删除成功"}


@router.patch("/memories/{conversation_id}/title")
def update_memory_title(
    conversation_id: str, 
    title: str,
    db: Session = Depends(get_db)
):
    """
    更新对话标题
    """
    conversation = db.query(Conversation).filter(
        Conversation.id == conversation_id
    ).first()
    
    if not conversation:
        raise HTTPException(status_code=404, detail="对话记录不存在")
    
    conversation.title = title
    conversation.updated_at = datetime.now()
    db.commit()
    
    return {"message": "标题更新成功", "title": title}
