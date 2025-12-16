"""
智能日记 Lite - FastAPI 后端入口
"""
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.api import chat, memory
from app.db.database import create_tables

# 创建应用
app = FastAPI(
    title="智能日记 Lite API",
    description="基于本地大模型的智能日记助手",
    version="1.0.0"
)

# CORS 配置
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],  # 开发环境允许所有来源
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# 注册路由
app.include_router(chat.router, prefix="/api", tags=["对话"])
app.include_router(memory.router, prefix="/api", tags=["记忆"])


@app.on_event("startup")
async def startup():
    """应用启动时初始化数据库"""
    create_tables()


@app.get("/")
async def root():
    """健康检查"""
    return {"status": "ok", "message": "智能日记 Lite API 运行中"}
