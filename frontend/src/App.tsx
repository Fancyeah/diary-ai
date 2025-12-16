import { useState, useEffect, useRef } from 'react';
import { useChat } from './hooks/useChat';
import {
  getMemories,
  getMemory,
  saveMemory,
  deleteMemory,
  updateMemoryTitle,
} from './services/api';
import type { ConversationListItem, Message } from './services/api';
import './index.css';

type Tab = 'home' | 'memory';

// 登录页面组件
function LoginPage({ onLogin }: { onLogin: (userId: string) => void }) {
  const [inputValue, setInputValue] = useState('');

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (inputValue.trim()) {
      onLogin(inputValue.trim());
    }
  };

  return (
    <div className="login-container">
      <div className="login-card">
        <div className="login-icon">📝</div>
        <h1 className="login-title">智能日记</h1>
        <p className="login-subtitle">请输入你的用户ID</p>
        <form onSubmit={handleSubmit}>
          <input
            type="text"
            className="login-input"
            placeholder="用户ID"
            value={inputValue}
            onChange={(e) => setInputValue(e.target.value)}
            autoFocus
          />
          <button type="submit" className="login-button" disabled={!inputValue.trim()}>
            进入
          </button>
        </form>
      </div>
    </div>
  );
}

function App() {
  // 用户ID状态
  const [userId, setUserId] = useState<string>(() => {
    return localStorage.getItem('diary_user_id') || '';
  });

  // 标签页状态
  const [activeTab, setActiveTab] = useState<Tab>('home');

  // 对话状态
  const [chatOpen, setChatOpen] = useState(false);
  const [conversationId, setConversationId] = useState<string>(() => {
    return localStorage.getItem('diary_current_conversation_id') || '';
  });
  const [chatTitle, setChatTitle] = useState<string>(() => {
    return localStorage.getItem('diary_current_title') || '';
  });
  const { messages, isStreaming, sendMessage, clearMessages, setMessages } = useChat();

  // 输入和滚动状态
  const [input, setInput] = useState('');
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const messagesContainerRef = useRef<HTMLDivElement>(null);
  const [shouldAutoScroll, setShouldAutoScroll] = useState(true);

  // 记忆列表
  const [memories, setMemories] = useState<ConversationListItem[]>([]);

  // 查看记忆
  const [viewOpen, setViewOpen] = useState(false);

  // 确认对话框状态
  const [confirmDialog, setConfirmDialog] = useState<{
    open: boolean;
    title: string;
    message: string;
    onConfirm: () => void;
  }>({ open: false, title: '', message: '', onConfirm: () => { } });
  const [viewingMemory, setViewingMemory] = useState<{ id: string; title: string; messages: Message[]; date: string } | null>(null);

  // 登录处理
  const handleLogin = (id: string) => {
    setUserId(id);
    localStorage.setItem('diary_user_id', id);
  };

  // 退出登录
  const handleLogout = () => {
    setUserId('');
    localStorage.removeItem('diary_user_id');
    // 清理当前会话数据
    localStorage.removeItem('diary_current_messages');
    localStorage.removeItem('diary_current_conversation_id');
    localStorage.removeItem('diary_current_title');
    clearMessages();
    setChatOpen(false);
    setActiveTab('home');
    setMemories([]);  // 清空记忆列表
  };

  // 持久化 conversationId 和 chatTitle
  useEffect(() => {
    localStorage.setItem('diary_current_conversation_id', conversationId);
  }, [conversationId]);

  useEffect(() => {
    localStorage.setItem('diary_current_title', chatTitle);
  }, [chatTitle]);

  // 持久化 messages 到 localStorage
  useEffect(() => {
    if (messages.length > 0) {
      localStorage.setItem('diary_current_messages', JSON.stringify(messages));
    }
  }, [messages]);

  // 初始化时从 localStorage 恢复 messages
  useEffect(() => {
    const savedMessages = localStorage.getItem('diary_current_messages');
    if (savedMessages && messages.length === 0) {
      try {
        const parsed = JSON.parse(savedMessages);
        if (Array.isArray(parsed) && parsed.length > 0) {
          setMessages(parsed);
        }
      } catch (e) {
        console.error('恢复消息失败', e);
      }
    }
  }, []); // 仅在组件挂载时执行一次

  // 加载记忆列表
  const loadMemories = async () => {
    if (!userId) return;
    try {
      const data = await getMemories(userId);
      setMemories(data);
    } catch (e) {
      console.error('加载记忆失败:', e);
    }
  };

  useEffect(() => {
    if (activeTab === 'memory' && userId) {
      loadMemories();
    }
  }, [activeTab, userId]);

  // 自动滚动到底部（仅当用户在底部时）
  useEffect(() => {
    if (shouldAutoScroll) {
      messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
    }
  }, [messages, shouldAutoScroll]);

  // 未登录时显示登录页面
  if (!userId) {
    return <LoginPage onLogin={handleLogin} />;
  }

  // 检测用户是否滚动离开底部
  const handleScroll = () => {
    const container = messagesContainerRef.current;
    if (!container) return;

    const { scrollTop, scrollHeight, clientHeight } = container;
    // 如果距离底部小于 10px，认为在底部
    const isAtBottom = scrollHeight - scrollTop - clientHeight < 10;
    setShouldAutoScroll(isAtBottom);
  };

  // 开始/继续对话
  const startNewChat = () => {
    // 只有当有进行中的会话（有消息）时才继续
    if (conversationId && messages.length > 0) {
      setChatOpen(true);
      return;
    }
    // 否则创建新会话（生成新ID，避免覆盖历史记录）
    setConversationId(Date.now().toString());
    setChatTitle('');
    clearMessages();
    localStorage.removeItem('diary_current_messages');
    localStorage.removeItem('diary_current_title');
    setChatOpen(true);
  };

  // 发送消息
  const handleSend = () => {
    if (input.trim() && !isStreaming) {
      sendMessage(input.trim());
      setInput('');
    }
  };

  // 保存对话
  const handleSave = async () => {
    if (messages.length === 0) return;

    // 确保有有效的会话ID
    let saveId = conversationId;
    if (!saveId) {
      saveId = Date.now().toString();
      setConversationId(saveId);
    }

    try {
      await saveMemory({
        conversation_id: saveId,
        user_id: userId,
        title: chatTitle.trim() || undefined,
        messages: messages,
      });
      setChatOpen(false);
      clearMessages();
      localStorage.removeItem('diary_current_messages');
      localStorage.removeItem('diary_current_conversation_id');
      localStorage.removeItem('diary_current_title');
      setConversationId('');
      setChatTitle('');
      setActiveTab('memory');
      loadMemories();
    } catch (e) {
      console.error('保存失败:', e);
    }
  };

  // 退出对话（后台继续）
  const handleExit = () => {
    setChatOpen(false);
  };

  // 删除当前对话
  const handleDelete = () => {
    setConfirmDialog({
      open: true,
      title: '删除对话',
      message: '确定要删除当前对话吗？此操作不可撤销。',
      onConfirm: () => {
        setChatOpen(false);
        clearMessages();
        localStorage.removeItem('diary_current_messages');
        localStorage.removeItem('diary_current_conversation_id');
        localStorage.removeItem('diary_current_title');
        setConversationId('');
        setChatTitle('');
        setConfirmDialog({ open: false, title: '', message: '', onConfirm: () => { } });
      },
    });
  };

  // 查看记忆
  const handleViewMemory = async (id: string) => {
    try {
      const data = await getMemory(id);
      setViewingMemory({
        id: data.id,
        title: data.title || '无标题',
        messages: data.messages.map(m => ({ role: m.role as 'user' | 'assistant', content: m.content })),
        date: new Date(data.created_at).toLocaleString('zh-CN'),
      });
      setViewOpen(true);
    } catch (e) {
      console.error('获取记忆失败:', e);
    }
  };

  // 删除记忆
  const handleDeleteMemory = () => {
    if (!viewingMemory) return;

    setConfirmDialog({
      open: true,
      title: '删除记忆',
      message: `确定要删除记忆「${viewingMemory.title}」吗？此操作不可撤销。`,
      onConfirm: async () => {
        try {
          await deleteMemory(viewingMemory.id);
          setViewOpen(false);
          setViewingMemory(null);
          loadMemories();
        } catch (e) {
          console.error('删除失败:', e);
        }
        setConfirmDialog({ open: false, title: '', message: '', onConfirm: () => { } });
      },
    });
  };

  // 更新记忆标题
  const handleUpdateMemoryTitle = async (newTitle: string) => {
    if (!viewingMemory) return;

    try {
      await updateMemoryTitle(viewingMemory.id, newTitle);
      setViewingMemory({ ...viewingMemory, title: newTitle });
      loadMemories();
    } catch (e) {
      console.error('更新标题失败:', e);
    }
  };

  return (
    <div className="app-container">
      {/* 导航栏 */}
      <nav className="nav-bar">
        <div className="nav-tabs">
          <button
            className={`nav-tab ${activeTab === 'home' ? 'active' : ''}`}
            onClick={() => setActiveTab('home')}
          >
            <span>🏠</span>
            <span>Home</span>
          </button>
          <button
            className={`nav-tab ${activeTab === 'memory' ? 'active' : ''}`}
            onClick={() => setActiveTab('memory')}
          >
            <span>📚</span>
            <span>Memory</span>
          </button>
        </div>
        <div className="nav-user">
          <span className="user-id">👤 {userId}</span>
          <button className="logout-button" onClick={handleLogout}>退出</button>
        </div>
      </nav>

      {/* 主内容 */}
      <main className="main-content">
        {/* Home 页面 */}
        <section className={`page ${activeTab === 'home' ? 'active' : ''}`}>
          <div className="home-content">
            <div className="hero-section">
              <div className="hero-icon">📝</div>
              <h1 className="hero-title">智能日记</h1>
              <p className="hero-subtitle">与AI对话，记录你的每一天</p>
            </div>
            <button className="chat-button" onClick={startNewChat}>
              <span>💬</span>
              <span>开始对话</span>
            </button>
          </div>
        </section>

        {/* Memory 页面 */}
        <section className={`page ${activeTab === 'memory' ? 'active' : ''}`}>
          <div className="memory-content">
            <div className="memory-header">
              <h2>回忆录</h2>
              <p className="memory-subtitle">你保存的对话记录</p>
            </div>

            {memories.length > 0 ? (
              <div className="memory-list">
                {memories.map(memory => (
                  <div
                    key={memory.id}
                    className="memory-item"
                    onClick={() => handleViewMemory(memory.id)}
                  >
                    <div className="memory-icon">📖</div>
                    <div className="memory-info">
                      <div className="memory-title">{memory.title || '无标题'}</div>
                      <div className="memory-date">
                        {new Date(memory.created_at).toLocaleString('zh-CN')}
                      </div>
                      {memory.preview && (
                        <div className="memory-preview">{memory.preview}</div>
                      )}
                    </div>
                    <span>→</span>
                  </div>
                ))}
              </div>
            ) : (
              <div className="empty-memory">
                <div className="empty-icon">📭</div>
                <p>还没有保存的记忆</p>
              </div>
            )}
          </div>
        </section>
      </main>

      {/* 对话窗口 */}
      <div className={`chat-overlay ${chatOpen ? 'active' : ''}`}>
        <div className="chat-window">
          <div className="chat-header">
            <input
              type="text"
              className="chat-title-input"
              placeholder="输入标题..."
              value={chatTitle}
              onChange={(e) => setChatTitle(e.target.value)}
            />
            <div className="chat-status">
              <span className={`status-dot ${isStreaming ? 'loading' : ''}`}></span>
              <span>{isStreaming ? '思考中...' : '就绪'}</span>
            </div>
          </div>

          <div className="chat-messages" ref={messagesContainerRef} onScroll={handleScroll}>
            {messages.map((msg, idx) => (
              <div key={idx} className={`message ${msg.role} ${isStreaming && idx === messages.length - 1 && msg.role === 'assistant' ? 'typing' : ''}`}>
                {msg.content}
              </div>
            ))}
            <div ref={messagesEndRef} />
          </div>

          <div className="chat-input-container">
            <textarea
              className="chat-input"
              placeholder="写下你的想法..."
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.shiftKey) {
                  e.preventDefault();
                  handleSend();
                }
              }}
            />
            <button
              className="send-button"
              onClick={handleSend}
              disabled={isStreaming || !input.trim()}
            >
              发送
            </button>
          </div>

          <div className="chat-actions">
            <button
              className="action-btn save-btn"
              onClick={handleSave}
              disabled={isStreaming || messages.length === 0}
            >
              <span>💾</span>
              <span>保存</span>
            </button>
            <button className="action-btn exit-btn" onClick={handleExit}>
              <span>↩️</span>
              <span>退出</span>
            </button>
            <button className="action-btn delete-btn" onClick={handleDelete}>
              <span>🗑️</span>
              <span>删除</span>
            </button>
          </div>
        </div>
      </div>

      {/* 查看记忆窗口 */}
      <div className={`chat-overlay ${viewOpen ? 'active' : ''}`}>
        <div className="chat-window">
          <div className="chat-header">
            <input
              type="text"
              className="chat-title-input"
              value={viewingMemory?.title || ''}
              onChange={(e) => {
                if (viewingMemory) {
                  setViewingMemory({ ...viewingMemory, title: e.target.value });
                }
              }}
              onBlur={(e) => handleUpdateMemoryTitle(e.target.value)}
            />
            <span style={{ fontSize: '13px', color: 'var(--text-muted)' }}>
              {viewingMemory?.date}
            </span>
          </div>

          <div className="chat-messages">
            {viewingMemory?.messages.map((msg, idx) => (
              <div key={idx} className={`message ${msg.role}`}>
                {msg.content}
              </div>
            ))}
          </div>

          <div className="chat-actions">
            <button className="action-btn exit-btn" onClick={() => setViewOpen(false)}>
              <span>↩️</span>
              <span>关闭</span>
            </button>
            <button className="action-btn delete-btn" onClick={handleDeleteMemory}>
              <span>🗑️</span>
              <span>删除记忆</span>
            </button>
          </div>
        </div>
      </div>

      {/* 确认对话框 */}
      {confirmDialog.open && (
        <div className="confirm-overlay">
          <div className="confirm-dialog">
            <div className="confirm-title">{confirmDialog.title}</div>
            <div className="confirm-message">{confirmDialog.message}</div>
            <div className="confirm-actions">
              <button
                className="confirm-btn cancel-btn"
                onClick={() => setConfirmDialog({ open: false, title: '', message: '', onConfirm: () => { } })}
              >
                取消
              </button>
              <button
                className="confirm-btn delete-confirm-btn"
                onClick={confirmDialog.onConfirm}
              >
                删除
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export default App;
