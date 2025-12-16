@echo off
echo 设置 CORS 环境变量并启动 Ollama...
set OLLAMA_ORIGINS=*
ollama serve
