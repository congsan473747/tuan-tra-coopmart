import React, { useState, useEffect, useRef } from 'react';
import CameraModule from './components/CameraModule';
import { PatrolLog, GeolocationState, Checkpoint } from './types';
import { generatePatrolSummary } from './services/geminiService';

// --- PHẦN KẾT NỐI FIREBASE ---
import { db } from './services/firebase';
import { 
  collection, 
  addDoc, 
  query, 
  orderBy, 
  onSnapshot, 
  deleteDoc, 
  doc,
  serverTimestamp 
} from 'firebase/firestore';

const App: React.FC = () => {
  const [activeTab, setActiveTab] = useState<'capture' | 'logs' | 'settings'>('capture');
  const [pendingTab, setPendingTab] = useState<'logs' | 'settings' | null>(null);
  const [isAuthenticated, setIsAuthenticated] = useState(false);
  const [showLogin, setShowLogin] = useState(false);
  const [loginUsername, setLoginUsername] = useState('');
  const [loginPassword, setLoginPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loginError, setLoginError] = useState('');
  const usernameRef = useRef<HTMLInputElement>(null);

  const [logs, setLogs] = useState<PatrolLog[]>([]);
  const [checkpoints, setCheckpoints] = useState<Checkpoint[]>([]);
  const [showCamera, setShowCamera] = useState(false);
  const [selectedCheckpointId, setSelectedCheckpointId] = useState('');
  const [newCheckpointName, setNewCheckpointName] = useState('');
  const [newCheckpointDesc, setNewCheckpointDesc] = useState('');
  
  const [geo, setGeo] = useState<GeolocationState>({ lat: null, lng: null, error: null });
  const [aiSummary, setAiSummary] = useState<string | null>(null);
  const [isGeneratingSummary, setIsGeneratingSummary] = useState(false);

  // 1. LẤY DỮ LIỆU REAL-TIME TỪ FIREBASE
  useEffect(() => {
    // Lắng nghe danh sách Điểm trực
    const unsubCheckpoints = onSnapshot(collection(db, "checkpoints"), (snapshot) => {
      const data = snapshot.docs.map(doc => ({ 
        id: doc.id, 
        ...doc.data() 
      } as Checkpoint));
      setCheckpoints(data);
    });

    // Lắng nghe danh sách Nhật ký (Logs) sắp xếp theo thời gian mới nhất
    const qLogs = query(collection(db, "logs"), orderBy("timestamp", "desc"));
    const unsubLogs = onSnapshot(qLogs, (snapshot) => {
      const data = snapshot.docs.map(doc => ({ 
        id: doc.id, 
        ...doc.data() 
      } as PatrolLog));
      setLogs(data);
    });

    return () => {
      unsubCheckpoints();
      unsubLogs();
    };
  }, []);

  // 2. LẤY TỌA ĐỘ GPS
  useEffect(() => {
    if (!navigator.geolocation) {
      setGeo(prev => ({ ...prev, error: 'Geolocation not supported' }));
      return;
    }

    const watcher = navigator.geolocation.watchPosition(
      (pos) => setGeo({ lat: pos.coords.latitude, lng: pos.coords.longitude, error: null }),
      (err) => setGeo(prev => ({ ...prev, error: err.message })),
      { enableHighAccuracy: true }
    );

    return () => navigator.geolocation.clearWatch(watcher);
  }, []);

  // 3. HÀM GỬI BÁO CÁO (LOG) LÊN FIREBASE
  const handleSubmitLog = async (photoUrl: string, notes: string) => {
    const selectedCheckpoint = checkpoints.find(c => c.id === selectedCheckpointId);
    
    const newLogData = {
      timestamp: new Date().toISOString(), // Lưu định dạng ISO để dễ sắp xếp
      locationName: selectedCheckpoint ? selectedCheckpoint.name : 'Không xác định',
      latitude: geo.lat,
      longitude: geo.lng,
      photoUrl: photoUrl, 
      notes: notes,
      status: 'Completed'
    };

    try {
      await addDoc(collection(db, "logs"), newLogData);
      setShowCamera(false);
      alert("✅ Đã gửi báo cáo tuần tra lên hệ thống!");
    } catch (error) {
      console.error("Lỗi Firebase Log:", error);
      alert("❌ Lỗi: Không thể gửi báo cáo. Vui lòng kiểm tra kết nối mạng!");
    }
  };

  // 4. HÀM THÊM ĐIỂM TRỰC MỚI LÊN FIREBASE
  const handleAddCheckpoint = async () => {
    if (!newCheckpointName.trim()) return;

    try {
      await addDoc(collection(db, "checkpoints"), {
        name: newCheckpointName,
        description: newCheckpointDesc,
        createdAt: serverTimestamp()
      });
      setNewCheckpointName('');
      setNewCheckpointDesc('');
      alert("✅ Đã thêm điểm trực mới!");
    } catch (error) {
      console.error("Lỗi thêm Checkpoint:", error);
      alert("❌ Không thể thêm điểm trực!");
    }
  };

  // 5. HÀM XÓA ĐIỂM TRỰC
  const handleDeleteCheckpoint = async (id: string) => {
    if (window.confirm("Bạn có chắc chắn muốn xóa điểm này?")) {
      try {
        await deleteDoc(doc(db, "checkpoints", id));
      } catch (error) {
        alert("Lỗi khi xóa!");
      }
    }
  };

  // --- PHẦN XỬ LÝ GIAO DIỆN (GIỮ NGUYÊN LOGIC CỦA BẠN) ---
  const handleLogin = (e: React.FormEvent) => {
    e.preventDefault();
    if (loginUsername === 'admin' && loginPassword === '473747') {
      setIsAuthenticated(true);
      setShowLogin(false);
      if (pendingTab) setActiveTab(pendingTab);
      setLoginError('');
    } else {
      setLoginError('Sai tài khoản hoặc mật khẩu!');
    }
  };

  const handleTabChange = (tab: 'capture' | 'logs' | 'settings') => {
    if (tab === 'capture') {
      setActiveTab(tab);
      setShowLogin(false);
    } else if (!isAuthenticated) {
      setPendingTab(tab);
      setShowLogin(true);
    } else {
      setActiveTab(tab);
    }
  };

  // Giao diện chính (Render)
  return (
    <div className="min-h-screen bg-slate-50 pb-32">
      {/* Header */}
      <header className="bg-slate-900 text-white p-6 shadow-2xl sticky top-0 z-50">
        <div className="max-w-4xl mx-auto flex justify-between items-center">
          <div>
            <h1 className="text-2xl font-black tracking-tighter uppercase">Smart Patrol</h1>
            <p className="text-xs text-slate-400 font-bold uppercase tracking-widest mt-1">Hệ thống giám sát tuần tra</p>
          </div>
          {geo.lat && (
            <div className="bg-white/10 px-4 py-2 rounded-2xl backdrop-blur-md border border-white/10">
              <span className="text-[10px] block text-slate-400 font-black uppercase mb-1">Vị trí hiện tại</span>
              <span className="text-xs font-mono font-bold text-emerald-400">{geo.lat.toFixed(5)}, {geo.lng?.toFixed(5)}</span>
            </div>
          )}
        </div>
      </header>

      <main className="max-w-4xl mx-auto p-4 mt-4">
        {showLogin ? (
          <div className="bg-white p-8 rounded-[3rem] shadow-2xl border border-slate-100 animate-in fade-in zoom-in duration-500">
            {/* Form đăng nhập */}
            <h2 className="text-3xl font-black text-slate-900 mb-8 uppercase tracking-tighter text-center">Xác thực quyền hạn</h2>
            <form onSubmit={handleLogin} className="space-y-6">
              <input 
                type="text" placeholder="Tài khoản" 
                className="w-full p-6 bg-slate-50 rounded-3xl border-2 border-transparent focus:border-slate-900 outline-none transition-all font-bold"
                value={loginUsername} onChange={(e) => setLoginUsername(e.target.value)}
              />
              <input 
                type="password" placeholder="Mật khẩu" 
                className="w-full p-6 bg-slate-50 rounded-3xl border-2 border-transparent focus:border-slate-900 outline-none transition-all font-bold"
                value={loginPassword} onChange={(e) => setLoginPassword(e.target.value)}
              />
              {loginError && <p className="text-red-500 font-bold text-center uppercase text-xs">{loginError}</p>}
              <button type="submit" className="w-full bg-slate-900 text-white p-6 rounded-3xl font-black uppercase tracking-widest hover:bg-slate-800 transition-all shadow-xl">Đăng nhập</button>
            </form>
          </div>
        ) : (
          <>
            {/* Tab Tuần tra (Capture) */}
            {activeTab === 'capture' && (
              <div className="space-y-6">
                <div className="bg-white p-8 rounded-[3rem] shadow-xl border border-slate-100">
                  <label className="block text-[10px] font-black uppercase tracking-[0.2em] text-slate-400 mb-4">Bước 1: Chọn vị trí tuần tra</label>
                  <select 
                    className="w-full p-6 bg-slate-50 rounded-3xl border-2 border-slate-100 focus:border-slate-900 outline-none transition-all font-bold appearance-none text-slate-900"
                    value={selectedCheckpointId}
                    onChange={(e) => setSelectedCheckpointId(e.target.value)}
                  >
                    <option value="">-- Chọn điểm trực --</option>
                    {checkpoints.map(cp => <option key={cp.id} value={cp.id}>{cp.name}</option>)}
                  </select>
                </div>

                <div className="bg-slate-900 p-8 rounded-[3.5rem] shadow-2xl text-center relative overflow-hidden group">
                  <div className="relative z-10">
                    <h3 className="text-white text-2xl font-black uppercase tracking-tighter mb-2">Bắt đầu kiểm tra</h3>
                    <p className="text-slate-400 text-xs font-bold uppercase tracking-widest mb-8">Yêu cầu chụp ảnh và xác nhận vị trí</p>
                    <button 
                      onClick={() => selectedCheckpointId ? setShowCamera(true) : alert('Vui lòng chọn điểm trực')}
                      className="bg-white text-slate-900 w-24 h-24 rounded-full flex items-center justify-center mx-auto hover:scale-110 active:scale-95 transition-all shadow-2xl"
                    >
                      <svg xmlns="http://www.w3.org/2000/svg" className="h-10 w-10" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.5} d="M3 9a2 2 0 012-2h.93a2 2 0 001.664-.89l.812-1.22A2 2 0 0110.07 4h3.86a2 2 0 011.664.89l.812 1.22A2 2 0 0018.07 7H19a2 2 0 012 2v9a2 2 0 01-2 2H5a2 2 0 01-2-2V9z" /><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.5} d="M15 13a3 3 0 11-6 0 3 3 0 016 0z" /></svg>
                    </button>
                  </div>
                </div>
              </div>
            )}

            {/* Tab Nhật ký (Logs) */}
            {activeTab === 'logs' && (
              <div className="space-y-4">
                <h2 className="text-2xl font-black text-slate-900 uppercase tracking-tighter mb-6">Lịch sử tuần tra</h2>
                {logs.length === 0 ? (
                  <p className="text-center text-slate-400 font-bold py-12 italic">Chưa có dữ liệu báo cáo...</p>
                ) : (
                  logs.map(log => (
                    <div key={log.id} className="bg-white p-6 rounded-3xl shadow-md border border-slate-100 flex gap-4">
                      {log.photoUrl && <img src={log.photoUrl} className="w-20 h-20 rounded-2xl object-cover shadow-sm" alt="Patrol" />}
                      <div className="flex-1">
                        <div className="flex justify-between items-start">
                          <h4 className="font-black text-slate-900 uppercase text-sm">{log.locationName}</h4>
                          <span className="text-[10px] font-bold text-slate-400">{new Date(log.timestamp).toLocaleString()}</span>
                        </div>
                        <p className="text-xs text-slate-500 mt-1 italic">"{log.notes}"</p>
                        <div className="mt-2 text-[10px] font-mono text-emerald-600 font-bold">GPS: {log.latitude?.toFixed(4)}, {log.longitude?.toFixed(4)}</div>
                      </div>
                    </div>
                  ))
                )}
              </div>
            )}

            {/* Tab Cài đặt (Settings) */}
            {activeTab === 'settings' && (
              <div className="space-y-6">
                <div className="bg-white p-8 rounded-[3rem] shadow-xl">
                  <h3 className="text-xl font-black text-slate-900 uppercase tracking-tighter mb-6">Thêm điểm trực mới</h3>
                  <div className="space-y-4">
                    <input 
                      type="text" placeholder="Tên điểm trực (ví dụ: Cổng A)" 
                      className="w-full p-5 bg-slate-50 rounded-2xl border-2 border-transparent focus:border-slate-900 outline-none transition-all font-bold"
                      value={newCheckpointName} onChange={(e) => setNewCheckpointName(e.target.value)}
                    />
                    <button onClick={handleAddCheckpoint} className="w-full bg-slate-900 text-white p-5 rounded-2xl font-black uppercase tracking-widest hover:bg-slate-800 transition-all shadow-lg">Lưu điểm trực</button>
                  </div>
                </div>

                <div className="bg-white p-8 rounded-[3rem] shadow-xl">
                  <h3 className="text-xl font-black text-slate-900 uppercase tracking-tighter mb-6">Danh sách điểm hiện có</h3>
                  <div className="space-y-2">
                    {checkpoints.map(cp => (
                      <div key={cp.id} className="flex justify-between items-center p-4 bg-slate-50 rounded-2xl font-bold text-slate-700">
                        <span>{cp.name}</span>
                        <button onClick={() => handleDeleteCheckpoint(cp.id)} className="text-red-500 p-2 hover:bg-red-50 rounded-xl transition-all">
                          <svg xmlns="http://www.w3.org/2000/svg" className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" /></svg>
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            )}
          </>
        )}
      </main>

      {/* Camera Module Overlay */}
      {showCamera && (
        <div className="fixed inset-0 z-[100] bg-black">
          <CameraModule 
            onCapture={handleSubmitLog} 
            onClose={() => setShowCamera(false)} 
          />
        </div>
      )}

      {/* Bottom Navigation */}
      <nav className="fixed bottom-8 left-1/2 -translate-x-1/2 bg-slate-900/90 backdrop-blur-2xl p-3 rounded-[3rem] shadow-[0_25px_50px_-12px_rgba(0,0,0,0.5)] flex gap-2 border border-white/10 z-50">
        <button onClick={() => handleTabChange('capture')} className={`flex items-center gap-4 px-8 py-5 rounded-[2.5rem] transition-all duration-500 ${activeTab === 'capture' ? 'bg-white text-slate-900 shadow-xl scale-105' : 'text-slate-400 hover:text-white'}`}>
          <svg xmlns="http://www.w3.org/2000/svg" className="h-6 w-6" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.5} d="M3 9a2 2 0 012-2h.93a2 2 0 001.664-.89l.812-1.22A2 2 0 0110.07 4h3.86a2 2 0 011.664.89l.812 1.22A2 2 0 0018.07 7H19a2 2 0 012 2v9a2 2 0 01-2 2H5a2 2 0 01-2-2V9z" /></svg>
          <span className={`text-sm font-black uppercase tracking-tighter ${activeTab === 'capture' ? 'block' : 'hidden md:block'}`}>Tuần tra</span>
        </button>
        <button onClick={() => handleTabChange('logs')} className={`flex items-center gap-4 px-8 py-5 rounded-[2.5rem] transition-all duration-500 ${activeTab === 'logs' && !showLogin ? 'bg-white text-slate-900 shadow-xl' : 'text-slate-400 hover:text-white'}`}>
          <svg xmlns="http://www.w3.org/2000/svg" className="h-6 w-6" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.5} d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" /></svg>
          <span className={`text-sm font-black uppercase tracking-tighter ${activeTab === 'logs' && !showLogin ? 'block' : 'hidden md:block'}`}>Lịch sử</span>
        </button>
        <button onClick={() => handleTabChange('settings')} className={`flex items-center gap-4 px-8 py-5 rounded-[2.5rem] transition-all duration-500 ${activeTab === 'settings' && !showLogin ? 'bg-white text-slate-900 shadow-xl' : 'text-slate-400 hover:text-white'}`}>
          <svg xmlns="http://www.w3.org/2000/svg" className="h-6 w-6" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.5} d="M10.325 4.317c.426-1.756 2.924-1.756 3.35 0a1.724 1.724 0 002.573 1.066c1.543-.94 3.31.826 2.37 2.37a1.724 1.724 0 001.065 2.572c1.756.426 1.756 2.924 0 3.35a1.724 1.724 0 00-1.066 2.573c.94 1.543-.826 3.31-2.37 2.37a1.724 1.724 0 00-2.572 1.065c-.426 1.756-2.924 1.756-3.35 0a1.724 1.724 0 00-2.573-1.066c-1.543.94-3.31-.826-2.37-2.37a1.724 1.724 0 00-1.065-2.572c-1.756-.426-1.756-2.924 0-3.35a1.724 1.724 0 001.066-2.573c-.94-1.543.826-3.31 2.37-2.37.996.608 2.296.07 2.572-1.065z" /><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.5} d="M15 12a3 3 0 11-6 0 3 3 0 016 0z" /></svg>
          <span className={`text-sm font-black uppercase tracking-tighter ${activeTab === 'settings' && !showLogin ? 'block' : 'hidden md:block'}`}>Cài đặt</span>
        </button>
      </nav>
    </div>
  );
};

export default App;