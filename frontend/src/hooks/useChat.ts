import { useState, useCallback, useRef } from 'react';
import { chatStream } from '../services/api';
import type { Message } from '../services/api';

interface UseChatReturn {
    messages: Message[];
    isStreaming: boolean;
    sendMessage: (content: string) => Promise<void>;
    clearMessages: () => void;
    setMessages: React.Dispatch<React.SetStateAction<Message[]>>;
}

/**
 * 对话 Hook - 处理与 AI 的流式对话
 */
export function useChat(): UseChatReturn {
    const [messages, setMessages] = useState<Message[]>([]);
    const [isStreaming, setIsStreaming] = useState(false);
    const abortRef = useRef<AbortController | null>(null);

    const sendMessage = useCallback(async (content: string) => {
        if (!content.trim() || isStreaming) return;

        // 添加用户消息
        const userMessage: Message = { role: 'user', content };
        setMessages(prev => [...prev, userMessage]);

        // 创建 AI 消息占位
        setMessages(prev => [...prev, { role: 'assistant', content: '' }]);

        setIsStreaming(true);
        abortRef.current = new AbortController();

        // 构造完整历史用于请求
        const messagesHistory = [...messages, userMessage];

        try {
            let fullResponse = '';

            for await (const chunk of chatStream(messagesHistory, abortRef.current.signal)) {
                fullResponse += chunk;
                // 更新最后一条消息
                setMessages(prev => {
                    const updated = [...prev];
                    updated[updated.length - 1] = { role: 'assistant', content: fullResponse };
                    return updated;
                });
            }
        } catch (error) {
            // 如果是用户主动取消，不显示错误信息
            if (error instanceof Error && error.name === 'AbortError') {
                return;
            }
            console.error('对话失败:', error);
            setMessages(prev => {
                const updated = [...prev];
                updated[updated.length - 1] = {
                    role: 'assistant',
                    content: '抱歉，连接出现问题。请检查后端服务是否正在运行。'
                };
                return updated;
            });
        } finally {
            setIsStreaming(false);
            abortRef.current = null;
        }
    }, [isStreaming, messages]);

    const clearMessages = useCallback(() => {
        // 如果正在流式响应，先中断
        if (abortRef.current) {
            abortRef.current.abort();
            abortRef.current = null;
        }
        setIsStreaming(false);
        setMessages([]);
    }, []);

    return {
        messages,
        isStreaming,
        sendMessage,
        clearMessages,
        setMessages,
    };
}
