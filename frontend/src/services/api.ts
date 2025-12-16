/**
 * API 服务 - 后端接口调用
 */

const API_BASE = 'http://localhost:8000/api';

// ===== 类型定义 =====
export interface Message {
    role: 'user' | 'assistant';
    content: string;
}

export interface ConversationListItem {
    id: string;
    title: string | null;
    created_at: string;
    preview: string | null;
}

export interface Conversation extends ConversationListItem {
    messages: Array<{
        id: number;
        role: string;
        content: string;
        created_at: string;
    }>;
}

export interface SaveConversationRequest {
    conversation_id: string;
    user_id: string;
    title?: string;
    messages: Message[];
}

// ===== API 函数 =====

/**
 * 流式对话 - 使用 SSE
 */
export async function* chatStream(messages: Message[], signal?: AbortSignal): AsyncGenerator<string> {
    const response = await fetch(`${API_BASE}/chat`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ messages }),
        signal,
    });

    if (!response.ok) {
        throw new Error(`API 请求失败: ${response.status}`);
    }

    const reader = response.body?.getReader();
    if (!reader) throw new Error('无法读取响应');

    const decoder = new TextDecoder();

    while (true) {
        const { done, value } = await reader.read();
        if (done) break;

        const chunk = decoder.decode(value, { stream: true });
        const lines = chunk.split('\n').filter(line => line.startsWith('data: '));

        for (const line of lines) {
            const data = line.slice(6); // 移除 "data: " 前缀
            try {
                const json = JSON.parse(data);
                if (json.content) {
                    yield json.content;
                }
                if (json.done) {
                    return;
                }
                if (json.error) {
                    throw new Error(json.error);
                }
            } catch (e) {
                // 忽略解析错误
            }
        }
    }
}

/**
 * 获取所有记忆列表
 */
export async function getMemories(userId: string): Promise<ConversationListItem[]> {
    const response = await fetch(`${API_BASE}/memories?user_id=${encodeURIComponent(userId)}`);
    if (!response.ok) throw new Error('获取记忆列表失败');
    return response.json();
}

/**
 * 获取单个记忆详情
 */
export async function getMemory(id: string): Promise<Conversation> {
    const response = await fetch(`${API_BASE}/memories/${id}`);
    if (!response.ok) throw new Error('获取记忆详情失败');
    return response.json();
}

/**
 * 保存对话
 */
export async function saveMemory(data: SaveConversationRequest): Promise<Conversation> {
    const response = await fetch(`${API_BASE}/memories`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(data),
    });
    if (!response.ok) throw new Error('保存失败');
    return response.json();
}

/**
 * 删除记忆
 */
export async function deleteMemory(id: string): Promise<void> {
    const response = await fetch(`${API_BASE}/memories/${id}`, {
        method: 'DELETE',
    });
    if (!response.ok) throw new Error('删除失败');
}

/**
 * 更新记忆标题
 */
export async function updateMemoryTitle(id: string, title: string): Promise<void> {
    const response = await fetch(`${API_BASE}/memories/${id}/title?title=${encodeURIComponent(title)}`, {
        method: 'PATCH',
    });
    if (!response.ok) throw new Error('更新标题失败');
}
