"""
数据库模型 - 对话和消息
"""
from datetime import datetime
from sqlalchemy import Column, String, Text, DateTime, ForeignKey, Integer
from sqlalchemy.orm import relationship

from app.db.database import Base


class Conversation(Base):
    """对话记录表"""
    __tablename__ = "conversations"

    id = Column(String(50), primary_key=True)
    user_id = Column(String(50), nullable=False, index=True)  # 用户ID，用于数据隔离
    title = Column(String(100), nullable=True)
    created_at = Column(DateTime, default=datetime.now)
    updated_at = Column(DateTime, default=datetime.now, onupdate=datetime.now)

    # 关联消息
    messages = relationship("Message", back_populates="conversation", cascade="all, delete-orphan")


class Message(Base):
    """消息表"""
    __tablename__ = "messages"

    id = Column(Integer, primary_key=True, autoincrement=True)
    conversation_id = Column(String(50), ForeignKey("conversations.id"), nullable=False)
    role = Column(String(20), nullable=False)  # 'user' or 'assistant'
    content = Column(Text, nullable=False)
    created_at = Column(DateTime, default=datetime.now)

    # 关联对话
    conversation = relationship("Conversation", back_populates="messages")
