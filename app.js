/**
 * 智能日记应用 - 主逻辑
 * 功能：标签切换、对话管理、本地大模型调用、会话持久化
 */

// ===== 配置 =====
const CONFIG = {
    // Ollama API 配置
    API_URL: 'http://localhost:11434/api/chat',

    MODEL: 'qwen2.5:7b-instruct',

    // 新增：模型参数配置
    OPTIONS: {
        num_ctx: 4096,   // 在这里设置上下文窗口大小 (默认是 2048)
        temperature: 0.7, // 可选：控制回答的创造性
        top_k: 40         // 可选
    }
};

// ===== 状态管理 =====
const state = {
    currentSession: null,      // 当前会话 { id, messages, createdAt, isStreaming }
    isStreaming: false,        // 是否正在接收流式响应
    abortController: null,     // 用于取消请求
    memories: []               // 保存的会话列表
};

// ===== DOM 元素 =====
const elements = {
    // 导航
    navTabs: document.querySelectorAll('.nav-tab'),
    pages: document.querySelectorAll('.page'),

    // Home
    startChatBtn: document.getElementById('start-chat-btn'),

    // Memory
    memoryList: document.getElementById('memory-list'),
    emptyMemory: document.getElementById('empty-memory'),

    // 对话窗口
    chatOverlay: document.getElementById('chat-overlay'),
    chatMessages: document.getElementById('chat-messages'),
    chatInput: document.getElementById('chat-input'),
    chatStatus: document.getElementById('chat-status'),
    sendBtn: document.getElementById('send-btn'),
    saveBtn: document.getElementById('save-btn'),
    exitBtn: document.getElementById('exit-btn'),
    deleteBtn: document.getElementById('delete-btn'),

    // 查看窗口
    viewOverlay: document.getElementById('view-overlay'),
    viewMessages: document.getElementById('view-messages'),
    viewTitle: document.getElementById('view-title'),
    viewDate: document.getElementById('view-date'),
    closeViewBtn: document.getElementById('close-view-btn'),
    deleteMemoryBtn: document.getElementById('delete-memory-btn')
};

// ===== 初始化 =====
function init() {
    loadMemories();
    bindEvents();
    renderMemoryList();
}

// ===== 事件绑定 =====
function bindEvents() {
    // 导航标签切换
    elements.navTabs.forEach(tab => {
        tab.addEventListener('click', () => switchTab(tab.dataset.tab));
    });

    // 开始对话
    elements.startChatBtn.addEventListener('click', startNewChat);

    // 发送消息
    elements.sendBtn.addEventListener('click', sendMessage);
    elements.chatInput.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' && !e.shiftKey) {
            e.preventDefault();
            sendMessage();
        }
    });

    // 自动调整输入框高度
    elements.chatInput.addEventListener('input', autoResizeTextarea);

    // 对话窗口操作
    elements.saveBtn.addEventListener('click', saveSession);
    elements.exitBtn.addEventListener('click', exitChat);
    elements.deleteBtn.addEventListener('click', deleteSession);

    // 查看窗口操作
    elements.closeViewBtn.addEventListener('click', closeViewWindow);
    elements.deleteMemoryBtn.addEventListener('click', deleteViewedMemory);
}

// ===== 标签切换 =====
function switchTab(tabName) {
    // 更新导航状态
    elements.navTabs.forEach(tab => {
        tab.classList.toggle('active', tab.dataset.tab === tabName);
    });

    // 更新页面显示
    elements.pages.forEach(page => {
        page.classList.toggle('active', page.id === tabName);
    });

    // 如果切换到 Memory，刷新列表
    if (tabName === 'memory') {
        renderMemoryList();
    }
}

// ===== 对话管理 =====
function startNewChat() {
    // 创建新会话
    state.currentSession = {
        id: Date.now().toString(),
        messages: [],
        createdAt: new Date().toISOString(),
        isStreaming: false
    };

    // 清空并显示对话窗口
    elements.chatMessages.innerHTML = '';
    elements.chatInput.value = '';
    elements.saveBtn.disabled = true;
    updateChatStatus('就绪', false);

    // 显示对话窗口
    elements.chatOverlay.classList.add('active');
    elements.chatInput.focus();
}

function openExistingChat() {
    // 如果有后台会话，恢复显示
    if (state.currentSession && state.currentSession.messages.length > 0) {
        renderMessages(elements.chatMessages, state.currentSession.messages);
        updateSaveButtonState();
    }

    elements.chatOverlay.classList.add('active');
    elements.chatInput.focus();
}

async function sendMessage() {
    const content = elements.chatInput.value.trim();
    if (!content || state.isStreaming) return;

    // 添加用户消息
    const userMessage = { role: 'user', content };
    state.currentSession.messages.push(userMessage);
    appendMessage('user', content);

    // 清空输入框
    elements.chatInput.value = '';
    elements.chatInput.style.height = 'auto';

    // 禁用保存按钮
    elements.saveBtn.disabled = true;

    // 调用 AI
    await callAI();
}

async function callAI() {
    state.isStreaming = true;
    state.abortController = new AbortController();
    updateChatStatus('思考中...', true);

    // 创建 AI 消息元素
    const aiMessageEl = appendMessage('assistant', '', true);
    let fullResponse = '';

    try {
        const response = await fetch(CONFIG.API_URL, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                model: CONFIG.MODEL,
                messages: [
                    { role: 'system', content: CONFIG.SYSTEM_PROMPT },
                    ...state.currentSession.messages
                ],
                stream: true
            }),
            signal: state.abortController.signal
        });

        if (!response.ok) {
            throw new Error(`API 请求失败: ${response.status}`);
        }

        const reader = response.body.getReader();
        const decoder = new TextDecoder();

        while (true) {
            const { done, value } = await reader.read();
            if (done) break;

            const chunk = decoder.decode(value, { stream: true });
            const lines = chunk.split('\n').filter(line => line.trim());

            for (const line of lines) {
                try {
                    const json = JSON.parse(line);
                    if (json.message && json.message.content) {
                        fullResponse += json.message.content;
                        aiMessageEl.textContent = fullResponse;
                        aiMessageEl.scrollIntoView({ behavior: 'smooth', block: 'end' });
                    }
                } catch (e) {
                    // 忽略解析错误
                }
            }
        }

        // 保存 AI 回复
        state.currentSession.messages.push({ role: 'assistant', content: fullResponse });
        aiMessageEl.classList.remove('typing');

    } catch (error) {
        if (error.name === 'AbortError') {
            aiMessageEl.textContent = fullResponse || '(已取消)';
        } else {
            console.error('AI 调用失败:', error);
            aiMessageEl.textContent = '抱歉，连接出现问题。请检查本地大模型是否正在运行。';
            aiMessageEl.style.color = 'var(--danger)';
        }
    } finally {
        state.isStreaming = false;
        state.abortController = null;
        updateChatStatus('就绪', false);
        updateSaveButtonState();
    }
}

function appendMessage(role, content, isTyping = false) {
    const messageEl = document.createElement('div');
    messageEl.className = `message ${role}${isTyping ? ' typing' : ''}`;
    messageEl.textContent = content;
    elements.chatMessages.appendChild(messageEl);
    messageEl.scrollIntoView({ behavior: 'smooth', block: 'end' });
    return messageEl;
}

function renderMessages(container, messages) {
    container.innerHTML = '';
    messages.forEach(msg => {
        const messageEl = document.createElement('div');
        messageEl.className = `message ${msg.role}`;
        messageEl.textContent = msg.content;
        container.appendChild(messageEl);
    });
}

function updateChatStatus(text, isLoading) {
    const statusDot = elements.chatStatus.querySelector('.status-dot');
    const statusText = elements.chatStatus.querySelector('.status-text');

    statusDot.classList.toggle('loading', isLoading);
    statusText.textContent = text;
}

function updateSaveButtonState() {
    // 只有在不流式传输且有消息时才启用保存按钮
    const canSave = !state.isStreaming &&
        state.currentSession &&
        state.currentSession.messages.length > 0;
    elements.saveBtn.disabled = !canSave;
}

function autoResizeTextarea() {
    const textarea = elements.chatInput;
    textarea.style.height = 'auto';
    textarea.style.height = Math.min(textarea.scrollHeight, 120) + 'px';
}

// ===== 会话操作 =====
function saveSession() {
    if (!state.currentSession || state.currentSession.messages.length === 0) return;

    // 生成标题（取第一条用户消息的前20个字符）
    const firstUserMsg = state.currentSession.messages.find(m => m.role === 'user');
    const title = firstUserMsg
        ? firstUserMsg.content.slice(0, 20) + (firstUserMsg.content.length > 20 ? '...' : '')
        : '新对话';

    // 创建记忆对象
    const memory = {
        id: state.currentSession.id,
        title,
        messages: [...state.currentSession.messages],
        createdAt: state.currentSession.createdAt,
        savedAt: new Date().toISOString()
    };

    // 检查是否已存在（更新）或新增
    const existingIndex = state.memories.findIndex(m => m.id === memory.id);
    if (existingIndex >= 0) {
        state.memories[existingIndex] = memory;
    } else {
        state.memories.unshift(memory);
    }

    // 保存到 localStorage
    saveMemories();

    // 关闭对话窗口
    closeChatWindow();

    // 切换到 Memory 页面
    switchTab('memory');
}

function exitChat() {
    // 只关闭窗口，不清除会话（后台继续）
    closeChatWindow();
}

function deleteSession() {
    // 取消正在进行的请求
    if (state.abortController) {
        state.abortController.abort();
    }

    // 清除当前会话
    state.currentSession = null;
    state.isStreaming = false;

    // 关闭窗口
    closeChatWindow();
}

function closeChatWindow() {
    elements.chatOverlay.classList.remove('active');
}

// ===== Memory 管理 =====
function loadMemories() {
    try {
        const stored = localStorage.getItem(CONFIG.STORAGE_KEY);
        state.memories = stored ? JSON.parse(stored) : [];
    } catch (e) {
        console.error('加载记忆失败:', e);
        state.memories = [];
    }
}

function saveMemories() {
    try {
        localStorage.setItem(CONFIG.STORAGE_KEY, JSON.stringify(state.memories));
    } catch (e) {
        console.error('保存记忆失败:', e);
    }
}

function renderMemoryList() {
    const hasMemories = state.memories.length > 0;

    elements.emptyMemory.classList.toggle('hidden', hasMemories);
    elements.memoryList.innerHTML = '';

    if (!hasMemories) return;

    state.memories.forEach(memory => {
        const item = createMemoryItem(memory);
        elements.memoryList.appendChild(item);
    });
}

function createMemoryItem(memory) {
    const item = document.createElement('div');
    item.className = 'memory-item';
    item.dataset.id = memory.id;

    // 格式化日期
    const date = new Date(memory.createdAt);
    const dateStr = date.toLocaleDateString('zh-CN', {
        year: 'numeric',
        month: 'long',
        day: 'numeric',
        hour: '2-digit',
        minute: '2-digit'
    });

    // 获取预览文本
    const firstMsg = memory.messages.find(m => m.role === 'user');
    const preview = firstMsg ? firstMsg.content.slice(0, 50) : '';

    item.innerHTML = `
        <div class="memory-icon">📖</div>
        <div class="memory-info">
            <div class="memory-title">${escapeHtml(memory.title)}</div>
            <div class="memory-date">${dateStr}</div>
            <div class="memory-preview">${escapeHtml(preview)}</div>
        </div>
        <div class="memory-arrow">→</div>
    `;

    item.addEventListener('click', () => viewMemory(memory.id));

    return item;
}

function viewMemory(memoryId) {
    const memory = state.memories.find(m => m.id === memoryId);
    if (!memory) return;

    // 设置查看窗口标题和日期
    elements.viewTitle.textContent = memory.title;

    const date = new Date(memory.createdAt);
    elements.viewDate.textContent = date.toLocaleDateString('zh-CN', {
        year: 'numeric',
        month: 'long',
        day: 'numeric',
        hour: '2-digit',
        minute: '2-digit'
    });

    // 渲染消息
    renderMessages(elements.viewMessages, memory.messages);

    // 保存当前查看的 ID
    elements.viewOverlay.dataset.memoryId = memoryId;

    // 显示查看窗口
    elements.viewOverlay.classList.add('active');
}

function closeViewWindow() {
    elements.viewOverlay.classList.remove('active');
}

function deleteViewedMemory() {
    const memoryId = elements.viewOverlay.dataset.memoryId;
    if (!memoryId) return;

    // 从列表中删除
    state.memories = state.memories.filter(m => m.id !== memoryId);
    saveMemories();

    // 关闭窗口并刷新列表
    closeViewWindow();
    renderMemoryList();
}

// ===== 工具函数 =====
function escapeHtml(text) {
    const div = document.createElement('div');
    div.textContent = text;
    return div.innerHTML;
}

// ===== 启动应用 =====
document.addEventListener('DOMContentLoaded', init);
