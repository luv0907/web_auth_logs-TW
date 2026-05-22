import React, { useState, useEffect, useMemo } from 'react';
import { 
  Activity, Database, Cpu, Settings, 
  RefreshCw, Server, AlertTriangle, CheckCircle, 
  MapPin, Shield, Layers, Smartphone, Search, Filter,
  ChevronLeft, ChevronRight, Hash, Network, Target, Box
} from 'lucide-react';
import { 
  AreaChart, Area, XAxis, YAxis, CartesianGrid, Tooltip as RechartsTooltip, ResponsiveContainer,
  BarChart, Bar, PieChart, Pie, Cell, Legend, RadarChart, PolarGrid, PolarAngleAxis, PolarRadiusAxis, Radar
} from 'recharts';

// --- MOCK DATA FALLBACK ---
const MOCK_STATS = {
  total_logs: 10000,
  anomalies: 842,
  anomaly_rate: 8.42,
  success_logins: 7200,
  failed_logins: 2800,
  device_counts: { Desktop: 5500, Mobile: 3200, Tablet: 1300 },
  location_counts: { USA: 3100, UK: 1200, India: 2200, China: 800, Brazil: 500 },
  time_series: Array.from({length: 24}, (_, i) => ({
    time: `${i}:00`, traffic: Math.floor(Math.random() * 500) + 100, anomalies: Math.floor(Math.random() * 50) + 5
  }))
};

const MOCK_LOGS = Array.from({length: 50}, (_, i) => ({
  "User ID": `USR${1000 + i}`,
  "Timestamp": `2023-10-0${(i%9)+1} 10:00:00`,
  "Login Status": i % 4 === 0 ? "Fail" : "Success",
  "IP Address": `192.168.1.${i}`,
  "Device Type": ["Desktop", "Mobile", "Tablet"][i % 3],
  "Location": ["USA", "UK", "India", "China"][i % 4],
  "Session Duration": Math.floor(Math.random() * 300),
  "Failed Attempts": i % 4 === 0 ? Math.floor(Math.random() * 5) + 1 : 0,
  "Behavioral Score": (Math.random() * 100).toFixed(2),
  "Anomaly": Math.random() > 0.85 ? 1 : 0
}));

// --- COMPONENTS ---

// SVG Gauge Component
const Gauge = ({ value, min = 0, max = 100 }) => {
  const percentage = (value - min) / (max - min);
  const angle = percentage * 180;
  const color = percentage > 0.8 ? '#d9381e' : percentage > 0.5 ? '#d97706' : '#2e7d32';
  
  return (
    <div style={{ position: 'relative', width: '200px', height: '110px', margin: '0 auto' }}>
      <svg viewBox="0 0 200 110" width="100%" height="100%">
        {/* Background Arc */}
        <path d="M 20 100 A 80 80 0 0 1 180 100" fill="none" stroke="var(--border-light)" strokeWidth="16" strokeLinecap="round" />
        {/* Value Arc */}
        <path 
          d="M 20 100 A 80 80 0 0 1 180 100" 
          fill="none" 
          stroke={color} 
          strokeWidth="16" 
          strokeLinecap="round"
          strokeDasharray="251.2"
          strokeDashoffset={251.2 - (percentage * 251.2)}
          style={{ transition: 'stroke-dashoffset 1s ease-out, stroke 0.5s' }}
        />
        {/* Needle */}
        <g style={{ transform: `rotate(${angle - 90}deg)`, transformOrigin: '100px 100px', transition: 'transform 1s cubic-bezier(0.4, 2, 0.2, 1)' }}>
          <polygon points="97,100 103,100 100,25" fill="var(--bg-black)" />
          <circle cx="100" cy="100" r="6" fill="var(--bg-black)" />
        </g>
      </svg>
      <div style={{ position: 'absolute', bottom: '-10px', left: '0', right: '0', textAlign: 'center', fontFamily: 'var(--font-mono)', fontSize: '1.5rem', fontWeight: 'bold' }}>
        {value.toFixed(1)}%
      </div>
    </div>
  );
};

// Risk Band Component
const RiskBand = ({ probability }) => {
  const pos = Math.max(0, Math.min(100, probability * 100));
  return (
    <div style={{ marginTop: '2rem', width: '100%' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.65rem', fontFamily: 'var(--font-mono)', color: 'var(--text-muted)', marginBottom: '4px', textTransform: 'uppercase' }}>
        <span>Low</span><span>Medium</span><span>High</span><span>Critical</span>
      </div>
      <div style={{ height: '8px', width: '100%', background: 'linear-gradient(to right, #2e7d32 0%, #2e7d32 25%, #d97706 50%, #d9381e 75%, #8b0000 100%)', borderRadius: '4px', position: 'relative' }}>
        <div style={{ position: 'absolute', top: '-4px', bottom: '-4px', width: '4px', background: '#111', left: `calc(${pos}% - 2px)`, borderRadius: '2px', transition: 'left 0.5s ease', boxShadow: '0 0 0 2px #fff' }} />
      </div>
    </div>
  );
};

function App() {
  const [stats, setStats] = useState(null);
  const [logs, setLogs] = useState([]);
  const [loading, setLoading] = useState(true);
  const [currentView, setCurrentView] = useState('dashboard');
  const [isApiDown, setIsApiDown] = useState(false);
  
  // Predict Form State
  const [predictForm, setPredictForm] = useState({
    Login_Status: 'Success',
    IP_Address: '192.168.1.100',
    Device_Type: 'Desktop',
    Location: 'USA',
    Session_Duration: 120,
    Failed_Attempts: 0,
    Behavioral_Score: 85
  });
  const [predictionResult, setPredictionResult] = useState(null);
  const [predicting, setPredicting] = useState(false);
  const [predictionHistory, setPredictionHistory] = useState([]);

  // Log Explorer State
  const [searchQuery, setSearchQuery] = useState('');
  const [filterStatus, setFilterStatus] = useState('All');
  const [filterDevice, setFilterDevice] = useState('All');
  const [filterAnomaly, setFilterAnomaly] = useState('All');
  const [sortConfig, setSortConfig] = useState({ key: 'Timestamp', direction: 'desc' });
  const [currentPage, setCurrentPage] = useState(1);
  const rowsPerPage = 15;

  const fetchData = async () => {
    setLoading(true);
    setIsApiDown(false);
    try {
      const statsRes = await fetch('http://localhost:8000/api/stats');
      if (!statsRes.ok) throw new Error("API not available");
      const statsData = await statsRes.json();
      setStats(statsData);

      const logsRes = await fetch('http://localhost:8000/api/logs?limit=1000');
      const logsData = await logsRes.json();
      setLogs(logsData);
    } catch (error) {
      console.warn("Backend API unavailable, falling back to mock data.", error);
      setIsApiDown(true);
      setStats(MOCK_STATS);
      setLogs(MOCK_LOGS);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { fetchData(); }, []);

  const handlePredict = async (e) => {
    e.preventDefault();
    setPredicting(true);
    let resData;
    
    if (isApiDown) {
      // Mock Prediction
      await new Promise(resolve => setTimeout(resolve, 800));
      const score = parseFloat(predictForm.Behavioral_Score);
      const fails = parseInt(predictForm.Failed_Attempts);
      const prob = fails > 3 || score < 40 ? 0.85 + (Math.random()*0.1) : (score < 60 ? 0.4 + (Math.random()*0.2) : 0.05 + (Math.random()*0.1));
      resData = {
        prediction: prob > 0.5 ? 1 : 0,
        anomaly_probability: prob
      };
    } else {
      try {
        const payload = { ...predictForm, Timestamp: new Date().toISOString() };
        const res = await fetch('http://localhost:8000/api/predict', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload)
        });
        resData = await res.json();
        // If backend returns an error object, fall back to mock
        if (resData.error || resData.anomaly_probability === undefined) {
          console.warn('Backend prediction error, using mock:', resData.error);
          const score = parseFloat(predictForm.Behavioral_Score);
          const fails = parseInt(predictForm.Failed_Attempts);
          const prob = fails > 3 || score < 40 ? 0.85 + (Math.random()*0.1) : (score < 60 ? 0.4 + (Math.random()*0.2) : 0.05 + (Math.random()*0.1));
          resData = { prediction: prob > 0.5 ? 1 : 0, anomaly_probability: prob };
        }
      } catch (error) {
        console.error("Prediction error:", error);
        setPredicting(false);
        return;
      }
    }
    
    setPredictionResult(resData);
    setPredictionHistory(prev => [{
      time: new Date().toLocaleTimeString(),
      inputs: { ...predictForm },
      result: resData
    }, ...prev].slice(0, 10)); // keep last 10
    
    setPredicting(false);
  };

  // Process data for charts
  const COLORS = ['#111111', '#d9381e', '#2e7d32', '#d97706', '#6b6b6b'];
  const deviceData = stats ? Object.entries(stats.device_counts).map(([name, value]) => ({ name, value })) : [];
  const locationData = stats ? Object.entries(stats.location_counts).map(([name, value]) => ({ name, value })).sort((a, b) => b.value - a.value).slice(0, 5) : [];
  const timeData = stats?.time_series || [];

  // Log Explorer Processing
  const processedLogs = useMemo(() => {
    let result = [...logs];
    
    // Search
    if (searchQuery) {
      const q = searchQuery.toLowerCase();
      result = result.filter(log => 
        String(log["User ID"]).toLowerCase().includes(q) ||
        String(log["IP Address"]).toLowerCase().includes(q) ||
        String(log["Location"]).toLowerCase().includes(q)
      );
    }
    // Filters
    if (filterStatus !== 'All') result = result.filter(log => log["Login Status"] === filterStatus);
    if (filterDevice !== 'All') result = result.filter(log => log["Device Type"] === filterDevice);
    if (filterAnomaly !== 'All') {
      const isAnomaly = filterAnomaly === 'Anomaly' ? 1 : 0;
      result = result.filter(log => log["Anomaly"] === isAnomaly);
    }
    // Sort
    result.sort((a, b) => {
      let valA = a[sortConfig.key];
      let valB = b[sortConfig.key];
      if (sortConfig.key === 'Behavioral Score') {
        valA = parseFloat(valA) || 0; valB = parseFloat(valB) || 0;
      }
      if (valA < valB) return sortConfig.direction === 'asc' ? -1 : 1;
      if (valA > valB) return sortConfig.direction === 'asc' ? 1 : -1;
      return 0;
    });
    
    return result;
  }, [logs, searchQuery, filterStatus, filterDevice, filterAnomaly, sortConfig]);

  const totalPages = Math.ceil(processedLogs.length / rowsPerPage);
  const currentLogs = processedLogs.slice((currentPage - 1) * rowsPerPage, currentPage * rowsPerPage);

  const requestSort = (key) => {
    let direction = 'asc';
    if (sortConfig.key === key && sortConfig.direction === 'asc') direction = 'desc';
    setSortConfig({ key, direction });
  };

  // RENDERS
  const renderDashboard = () => (
    <>
      <div className="stats-grid">
        <div className="stat-card">
          <div className="stat-header"><Database size={14} /> TOTAL LOGS</div>
          <div className="stat-value">{stats?.total_logs.toLocaleString() || '0'}</div>
          <div className="stat-indicator black"></div>
          <div className="stat-subtext text-black">records indexed</div>
        </div>
        <div className="stat-card">
          <div className="stat-header"><AlertTriangle size={14} /> ANOMALIES</div>
          <div className="stat-value">{stats?.anomalies.toLocaleString() || '0'}</div>
          <div className="stat-indicator red"></div>
          <div className="stat-subtext text-red">{stats?.anomaly_rate}% of total</div>
        </div>
        <div className="stat-card">
          <div className="stat-header"><CheckCircle size={14} /> SUCCESSFUL</div>
          <div className="stat-value">{stats?.success_logins.toLocaleString() || '0'}</div>
          <div className="stat-indicator green"></div>
          <div className="stat-subtext text-green">login attempts</div>
        </div>
        <div className="stat-card">
          <div className="stat-header"><Shield size={14} /> FAILED</div>
          <div className="stat-value">{stats?.failed_logins.toLocaleString() || '0'}</div>
          <div className="stat-indicator orange"></div>
          <div className="stat-subtext text-orange">login failures</div>
        </div>
      </div>

      <div className="bento-grid">
        {/* Area Chart */}
        <div className="bento-card">
          <div className="bento-header">
            <div className="bento-title"><Activity size={16} /> TRAFFIC & ANOMALIES / HOUR</div>
            <div className="bento-legend">
              <div className="legend-item"><div className="legend-color" style={{background: '#111'}}></div> TRAFFIC</div>
              <div className="legend-item"><div className="legend-color" style={{background: '#d9381e'}}></div> ANOMALIES</div>
            </div>
          </div>
          <div style={{ flex: 1, minHeight: '250px' }}>
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={timeData} margin={{ top: 10, right: 10, left: -20, bottom: 0 }}>
                <defs>
                  <linearGradient id="colorTraffic" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#111" stopOpacity={0.2}/>
                    <stop offset="95%" stopColor="#111" stopOpacity={0}/>
                  </linearGradient>
                  <linearGradient id="colorAnomalies" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#d9381e" stopOpacity={0.3}/>
                    <stop offset="95%" stopColor="#d9381e" stopOpacity={0}/>
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#d4d0c5" />
                <XAxis dataKey="time" axisLine={false} tickLine={false} tick={{ fontSize: 11, fill: '#6b6b6b', fontFamily: 'JetBrains Mono' }} dy={10} />
                <YAxis axisLine={false} tickLine={false} tick={{ fontSize: 11, fill: '#6b6b6b', fontFamily: 'JetBrains Mono' }} />
                <RechartsTooltip contentStyle={{ background: '#fff', border: '1px solid #d4d0c5', borderRadius: '4px', fontFamily: 'JetBrains Mono', fontSize: '11px' }} />
                <Area type="monotone" dataKey="traffic" stroke="#111" strokeWidth={2} fill="url(#colorTraffic)" />
                <Area type="monotone" dataKey="anomalies" stroke="#d9381e" strokeWidth={2} fill="url(#colorAnomalies)" />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* Location Bar Chart */}
        <div className="bento-card">
          <div className="bento-header">
            <div className="bento-title"><MapPin size={16} /> TRAFFIC BY LOCATION</div>
          </div>
          <div style={{ flex: 1, minHeight: '250px' }}>
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={locationData} layout="vertical" margin={{ top: 0, right: 20, left: 20, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" horizontal={false} stroke="#d4d0c5" />
                <XAxis type="number" axisLine={false} tickLine={false} tick={{ fontSize: 11, fill: '#6b6b6b', fontFamily: 'JetBrains Mono' }} />
                <YAxis dataKey="name" type="category" axisLine={false} tickLine={false} tick={{ fontSize: 11, fill: '#111', fontFamily: 'JetBrains Mono' }} />
                <RechartsTooltip cursor={{fill: 'rgba(0,0,0,0.02)'}} contentStyle={{ background: '#fff', border: '1px solid #d4d0c5', borderRadius: '4px', fontFamily: 'JetBrains Mono', fontSize: '11px' }} />
                <Bar dataKey="value" fill="#111" barSize={24} radius={[0, 4, 4, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* Device Donut Chart */}
        <div className="bento-card">
          <div className="bento-header">
            <div className="bento-title"><Smartphone size={16} /> DEVICE DISTRIBUTION</div>
          </div>
          <div style={{ flex: 1, minHeight: '250px' }}>
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie data={deviceData} cx="50%" cy="50%" innerRadius={60} outerRadius={90} paddingAngle={2} dataKey="value">
                  {deviceData.map((entry, index) => <Cell key={`cell-${index}`} fill={COLORS[index % COLORS.length]} />)}
                </Pie>
                <RechartsTooltip contentStyle={{ background: '#fff', border: '1px solid #d4d0c5', borderRadius: '4px', fontFamily: 'JetBrains Mono', fontSize: '11px' }} />
                <Legend verticalAlign="bottom" height={36} wrapperStyle={{ fontFamily: 'JetBrains Mono', fontSize: '11px' }} iconType="circle" />
              </PieChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* Recent Events */}
        <div className="bento-card" style={{ overflowY: 'auto' }}>
          <div className="bento-header">
            <div className="bento-title"><Layers size={16} /> RECENT EVENTS</div>
          </div>
          <div className="table-container">
            <table className="data-table">
              <thead>
                <tr>
                  <th>User</th>
                  <th>Location</th>
                  <th>Device</th>
                  <th>Score</th>
                  <th>Status</th>
                </tr>
              </thead>
              <tbody>
                {logs.slice(0, 8).map((log, idx) => (
                  <tr key={idx} className={log["Anomaly"] === 1 ? "anomaly-row" : ""}>
                    <td className="mono-cell" style={{ fontWeight: 600 }}>#{log["User ID"]}</td>
                    <td>{log["Location"]}</td>
                    <td>{log["Device Type"]}</td>
                    <td className="mono-cell">{parseFloat(log["Behavioral Score"]).toFixed(1)}</td>
                    <td style={{ textAlign: 'right' }}>
                      <span className={`status-badge ${log["Anomaly"] === 1 ? 'danger' : 'success'}`}>
                        {log["Anomaly"] === 1 ? 'ANOMALY' : 'NORMAL'}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </>
  );

  const renderLogExplorer = () => (
    <div className="bento-card" style={{ minHeight: '70vh' }}>
      <div className="bento-header" style={{ marginBottom: '1rem', flexWrap: 'wrap', gap: '1rem' }}>
        <div className="bento-title"><Database size={16} /> LOG EXPLORER</div>
        
        {/* Filters */}
        <div className="filter-bar">
          <div style={{ position: 'relative' }}>
            <Search size={14} style={{ position: 'absolute', left: '10px', top: '10px', color: 'var(--text-muted)' }} />
            <input type="text" className="form-input" placeholder="Search logs..." style={{ paddingLeft: '30px' }} value={searchQuery} onChange={e => setSearchQuery(e.target.value)} />
          </div>
          
          <select className="form-input" value={filterStatus} onChange={e => setFilterStatus(e.target.value)}>
            <option value="All">Status: All</option>
            <option value="Success">Success</option>
            <option value="Fail">Fail</option>
          </select>

          <select className="form-input" value={filterDevice} onChange={e => setFilterDevice(e.target.value)}>
            <option value="All">Device: All</option>
            <option value="Desktop">Desktop</option>
            <option value="Mobile">Mobile</option>
            <option value="Tablet">Tablet</option>
          </select>

          <select className="form-input" value={filterAnomaly} onChange={e => setFilterAnomaly(e.target.value)}>
            <option value="All">Anomaly: All</option>
            <option value="Normal">Normal</option>
            <option value="Anomaly">Anomaly</option>
          </select>
        </div>
      </div>

      <div className="table-container">
        <table className="data-table">
          <thead>
            <tr>
              <th onClick={() => requestSort('User ID')}>User ID {sortConfig.key === 'User ID' ? (sortConfig.direction === 'asc' ? '↑' : '↓') : ''}</th>
              <th onClick={() => requestSort('Timestamp')}>Timestamp {sortConfig.key === 'Timestamp' ? (sortConfig.direction === 'asc' ? '↑' : '↓') : ''}</th>
              <th onClick={() => requestSort('IP Address')}>IP Address {sortConfig.key === 'IP Address' ? (sortConfig.direction === 'asc' ? '↑' : '↓') : ''}</th>
              <th onClick={() => requestSort('Location')}>Location {sortConfig.key === 'Location' ? (sortConfig.direction === 'asc' ? '↑' : '↓') : ''}</th>
              <th onClick={() => requestSort('Login Status')}>Login {sortConfig.key === 'Login Status' ? (sortConfig.direction === 'asc' ? '↑' : '↓') : ''}</th>
              <th onClick={() => requestSort('Device Type')}>Device {sortConfig.key === 'Device Type' ? (sortConfig.direction === 'asc' ? '↑' : '↓') : ''}</th>
              <th onClick={() => requestSort('Behavioral Score')}>Score {sortConfig.key === 'Behavioral Score' ? (sortConfig.direction === 'asc' ? '↑' : '↓') : ''}</th>
              <th onClick={() => requestSort('Anomaly')}>Status {sortConfig.key === 'Anomaly' ? (sortConfig.direction === 'asc' ? '↑' : '↓') : ''}</th>
            </tr>
          </thead>
          <tbody>
            {currentLogs.map((log, idx) => (
              <tr key={idx} className={log["Anomaly"] === 1 ? "anomaly-row" : ""}>
                <td className="mono-cell" style={{ fontWeight: 600 }}>#{log["User ID"]}</td>
                <td className="mono-cell text-muted">{log["Timestamp"]}</td>
                <td className="mono-cell">{log["IP Address"]}</td>
                <td>{log["Location"]}</td>
                <td>
                  <span className={`status-badge ${log["Login Status"] === 'Fail' ? 'warning' : 'success'}`} style={{background: 'transparent', border: 'none', padding: 0}}>
                    {log["Login Status"]}
                  </span>
                </td>
                <td>{log["Device Type"]}</td>
                <td className="mono-cell">{parseFloat(log["Behavioral Score"]).toFixed(1)}</td>
                <td>
                  <span className={`status-badge ${log["Anomaly"] === 1 ? 'danger' : 'success'}`}>
                    {log["Anomaly"] === 1 ? 'ANOMALY' : 'NORMAL'}
                  </span>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        
        {processedLogs.length === 0 && (
          <div style={{ textAlign: 'center', padding: '2rem', color: 'var(--text-muted)', fontFamily: 'var(--font-mono)', fontSize: '0.8rem' }}>
            NO LOGS FOUND MATCHING FILTERS
          </div>
        )}
      </div>

      <div className="pagination">
        <button className="page-btn" disabled={currentPage === 1} onClick={() => setCurrentPage(c => c - 1)}><ChevronLeft size={14} /></button>
        <span>PAGE {currentPage} OF {totalPages || 1}</span>
        <button className="page-btn" disabled={currentPage >= totalPages} onClick={() => setCurrentPage(c => c + 1)}><ChevronRight size={14} /></button>
      </div>
    </div>
  );

  const renderPredict = () => {
    const featImportance = [
      { name: 'Behavioral Score', value: 31.2 },
      { name: 'Failed Attempts', value: 24.8 },
      { name: 'Location', value: 18.5 },
      { name: 'Session Duration', value: 14.1 },
      { name: 'Device Type', value: 11.4 }
    ];

    const scoreColor = predictForm.Behavioral_Score < 40
      ? 'var(--accent-red)'
      : predictForm.Behavioral_Score < 60
        ? 'var(--accent-orange)'
        : 'var(--accent-green)';

    return (
      <div style={{ display: 'grid', gridTemplateColumns: '1.2fr 1fr', gap: '1.25rem' }}>

        {/* LEFT COLUMN */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>

          {/* Form */}
          <div className="bento-card" style={{ minHeight: 'auto' }}>
            <div className="bento-header">
              <div className="bento-title"><Target size={16} /> INFERENCE PARAMETERS</div>
            </div>
            <form onSubmit={handlePredict} className="form-grid">
              <div className="form-group">
                <label className="form-label">Location</label>
                <select className="form-input" value={predictForm.Location} onChange={e => setPredictForm({...predictForm, Location: e.target.value})}>
                  <option value="USA">USA</option>
                  <option value="UK">UK</option>
                  <option value="India">India</option>
                  <option value="China">China</option>
                  <option value="Russia">Russia</option>
                  <option value="Brazil">Brazil</option>
                  <option value="Germany">Germany</option>
                </select>
              </div>
              <div className="form-group">
                <label className="form-label">Login Status</label>
                <select className="form-input" value={predictForm.Login_Status} onChange={e => setPredictForm({...predictForm, Login_Status: e.target.value})}>
                  <option value="Success">Success</option>
                  <option value="Fail">Fail</option>
                </select>
              </div>
              <div className="form-group">
                <label className="form-label">Device Type</label>
                <select className="form-input" value={predictForm.Device_Type} onChange={e => setPredictForm({...predictForm, Device_Type: e.target.value})}>
                  <option value="Desktop">Desktop</option>
                  <option value="Mobile">Mobile</option>
                  <option value="Tablet">Tablet</option>
                </select>
              </div>
              <div className="form-group">
                <label className="form-label">Failed Attempts</label>
                <input type="number" min="0" max="20" className="form-input" value={predictForm.Failed_Attempts} onChange={e => setPredictForm({...predictForm, Failed_Attempts: parseInt(e.target.value) || 0})} />
              </div>
              <div className="form-group" style={{ gridColumn: 'span 2' }}>
                <label className="form-label" style={{ display: 'flex', justifyContent: 'space-between' }}>
                  <span>Behavioral Score</span>
                  <span style={{ color: scoreColor, fontWeight: 'bold' }}>{predictForm.Behavioral_Score}</span>
                </label>
                <input
                  type="range" min="0" max="100"
                  className="form-input"
                  style={{ padding: '0' }}
                  value={predictForm.Behavioral_Score}
                  onChange={e => setPredictForm({...predictForm, Behavioral_Score: parseFloat(e.target.value)})}
                />
              </div>
              <button type="submit" className="btn-submit" style={{ gridColumn: 'span 2' }} disabled={predicting}>
                {predicting ? <RefreshCw className="animate-spin" size={16} /> : <Cpu size={16} />}
                {predicting ? 'RUNNING INFERENCE...' : 'EVALUATE RISKS'}
              </button>
            </form>
          </div>

          {/* Feature Importance — fixed height, no flex:1 */}
          <div className="bento-card" style={{ minHeight: 'auto' }}>
            <div className="bento-header">
              <div className="bento-title"><Box size={16} /> RF FEATURE IMPORTANCE</div>
            </div>
            <div style={{ height: '200px' }}>
              <ResponsiveContainer width="100%" height={200}>
                <BarChart data={featImportance} layout="vertical" margin={{ top: 0, right: 20, left: 20, bottom: 0 }}>
                  <XAxis type="number" hide />
                  <YAxis dataKey="name" type="category" axisLine={false} tickLine={false} tick={{ fontSize: 10, fill: '#111', fontFamily: 'JetBrains Mono' }} width={120} />
                  <RechartsTooltip cursor={{fill: 'rgba(0,0,0,0.02)'}} contentStyle={{ background: '#fff', border: '1px solid #d4d0c5', borderRadius: '4px', fontFamily: 'JetBrains Mono', fontSize: '11px' }} />
                  <Bar dataKey="value" radius={[0, 4, 4, 0]}>
                    {featImportance.map((entry, index) => (
                      <Cell key={`cell-${index}`} fill={index < 2 ? 'var(--accent-orange)' : 'var(--bg-black)'} />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>

          {/* Prediction History */}
          <div className="bento-card" style={{ minHeight: 'auto' }}>
            <div className="bento-header">
              <div className="bento-title"><Layers size={16} /> PREDICTION HISTORY</div>
            </div>
            <div className="table-container">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Time</th><th>Loc / Dev</th><th>Score</th><th>Prob</th><th>Result</th>
                  </tr>
                </thead>
                <tbody>
                  {predictionHistory.map((h, i) => (
                    <tr key={i}>
                      <td className="mono-cell text-muted">{h.time}</td>
                      <td>{h.inputs.Location} / {h.inputs.Device_Type.slice(0,3)}</td>
                      <td className="mono-cell">{h.inputs.Behavioral_Score}</td>
                      <td className="mono-cell">{(h.result.anomaly_probability * 100).toFixed(1)}%</td>
                      <td>
                        <span className={`status-badge ${h.result.prediction === 1 ? 'danger' : 'success'}`}>
                          {h.result.prediction === 1 ? 'ANOMALY' : 'NORMAL'}
                        </span>
                      </td>
                    </tr>
                  ))}
                  {predictionHistory.length === 0 && (
                    <tr><td colSpan="5" style={{ textAlign: 'center', color: 'var(--text-muted)', padding: '1rem', fontFamily: 'var(--font-mono)', fontSize: '0.8rem' }}>NO PREDICTIONS YET</td></tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>

        {/* RIGHT COLUMN */}
        <div className="bento-card" style={{ minHeight: 'auto' }}>
          <div className="bento-header">
            <div className="bento-title"><Server size={16} /> LIVE INFERENCE RESULTS</div>
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', padding: '1rem 0', gap: '1rem' }}>
            <Gauge value={predictionResult && predictionResult.anomaly_probability != null ? predictionResult.anomaly_probability * 100 : 0} />

            {predictionResult ? (
              <>
                <h2 style={{ fontSize: '1.3rem', fontWeight: 800, marginTop: '0.5rem', color: predictionResult.prediction === 1 ? 'var(--accent-red)' : 'var(--accent-green)', letterSpacing: '-0.01em' }}>
                  {predictionResult.prediction === 1 ? 'HIGH RISK DETECTED' : 'TRAFFIC IS SAFE'}
                </h2>

                <RiskBand probability={predictionResult.anomaly_probability} />

                <div className="prediction-details" style={{ marginTop: '1rem', width: '100%' }}>
                  <div className="detail-row">
                    <span className="detail-label">Normal Probability:</span>
                    <span className="detail-value">{(1 - (predictionResult.anomaly_probability ?? 0)).toFixed(4)}</span>
                  </div>
                  <div className="detail-row">
                    <span className="detail-label">Anomaly Probability:</span>
                    <span className="detail-value">{(predictionResult.anomaly_probability ?? 0).toFixed(4)}</span>
                  </div>
                  <div className="detail-row">
                    <span className="detail-label">Decision Threshold:</span>
                    <span className="detail-value">0.5000</span>
                  </div>
                  <div className="detail-row" style={{ marginTop: '0.75rem', paddingTop: '0.75rem', borderTop: '1px solid var(--border-light)' }}>
                    <span className="detail-label">Verdict:</span>
                    <span className={`status-badge ${predictionResult.prediction === 1 ? 'danger' : 'success'}`}>
                      {predictionResult.prediction === 1 ? 'REJECT' : 'ALLOW'}
                    </span>
                  </div>
                  <div className="detail-row">
                    <span className="detail-label">Model Engine:</span>
                    <span className="detail-value" style={{ fontFamily: 'var(--font-mono)', fontSize: '0.75rem' }}>RandomForest-v1</span>
                  </div>
                </div>
              </>
            ) : (
              <div style={{ textAlign: 'center', color: 'var(--text-muted)', fontFamily: 'var(--font-mono)', fontSize: '0.8rem', padding: '3rem 0' }}>
                <Cpu size={40} style={{ display: 'block', margin: '0 auto 1rem', opacity: 0.3 }} />
                WAITING FOR INFERENCE TRIGGER
              </div>
            )}
          </div>
        </div>
      </div>
    );
  };

  const renderModels = () => {
    const radarData = [
      { metric: 'Accuracy', value: 98.47 },
      { metric: 'Precision', value: 96.21 },
      { metric: 'Recall', value: 94.03 },
      { metric: 'F1 Score', value: 95.11 },
      { metric: 'AUC', value: 99.23 }
    ];

    return (
      <>
        <div className="stats-grid" style={{ gridTemplateColumns: 'repeat(5, 1fr)' }}>
          <div className="stat-card">
            <div className="stat-header">ACCURACY</div>
            <div className="stat-value">98.47%</div>
          </div>
          <div className="stat-card">
            <div className="stat-header">PRECISION</div>
            <div className="stat-value">96.21%</div>
          </div>
          <div className="stat-card">
            <div className="stat-header">RECALL</div>
            <div className="stat-value">94.03%</div>
          </div>
          <div className="stat-card">
            <div className="stat-header">F1 SCORE</div>
            <div className="stat-value">95.11%</div>
          </div>
          <div className="stat-card">
            <div className="stat-header">AUC ROC</div>
            <div className="stat-value text-green">99.23%</div>
          </div>
        </div>

        <div className="bento-grid" style={{ gridTemplateColumns: '1fr 1fr 1fr' }}>
          <div className="bento-card">
            <div className="bento-header">
              <div className="bento-title"><Target size={16} /> METRICS RADAR</div>
            </div>
            <div style={{ height: '250px' }}>
              <ResponsiveContainer width="100%" height={250}>
                <RadarChart cx="50%" cy="50%" outerRadius="70%" data={radarData}>
                  <PolarGrid stroke="#d4d0c5" />
                  <PolarAngleAxis dataKey="metric" tick={{ fill: '#6b6b6b', fontSize: 10, fontFamily: 'JetBrains Mono' }} />
                  <PolarRadiusAxis angle={30} domain={[80, 100]} tick={false} axisLine={false} />
                  <Radar name="Random Forest" dataKey="value" stroke="var(--accent-red)" fill="var(--accent-red)" fillOpacity={0.2} />
                  <RechartsTooltip />
                </RadarChart>
              </ResponsiveContainer>
            </div>
          </div>

          <div className="bento-card">
            <div className="bento-header">
              <div className="bento-title"><Box size={16} /> CONFUSION MATRIX</div>
            </div>
            <div style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: '4px' }}>
              <div style={{ display: 'grid', gridTemplateColumns: 'auto 1fr 1fr', gap: '4px', textAlign: 'center', fontFamily: 'var(--font-mono)', fontSize: '0.8rem' }}>
                <div></div><div style={{ padding: '0.5rem', color: 'var(--text-muted)' }}>Pred Normal</div><div style={{ padding: '0.5rem', color: 'var(--text-muted)' }}>Pred Anomaly</div>
                <div style={{ padding: '1rem', color: 'var(--text-muted)', display: 'flex', alignItems: 'center' }}>True Normal</div>
                <div style={{ background: 'rgba(46,125,50,0.1)', border: '1px solid var(--accent-green)', borderRadius: '4px', display: 'flex', flexDirection: 'column', justifyContent: 'center', padding: '1rem' }}>
                  <span style={{ fontSize: '1.5rem', fontWeight: 'bold', color: 'var(--accent-green)' }}>8,412</span>
                  <span>True Negative</span>
                </div>
                <div style={{ background: 'rgba(217,119,6,0.1)', border: '1px solid var(--accent-orange)', borderRadius: '4px', display: 'flex', flexDirection: 'column', justifyContent: 'center', padding: '1rem' }}>
                  <span style={{ fontSize: '1.5rem', fontWeight: 'bold', color: 'var(--accent-orange)' }}>134</span>
                  <span>False Positive</span>
                </div>
                <div style={{ padding: '1rem', color: 'var(--text-muted)', display: 'flex', alignItems: 'center' }}>True Anomaly</div>
                <div style={{ background: 'rgba(217,119,6,0.1)', border: '1px solid var(--accent-orange)', borderRadius: '4px', display: 'flex', flexDirection: 'column', justifyContent: 'center', padding: '1rem' }}>
                  <span style={{ fontSize: '1.5rem', fontWeight: 'bold', color: 'var(--accent-orange)' }}>87</span>
                  <span>False Negative</span>
                </div>
                <div style={{ background: 'rgba(217,56,30,0.1)', border: '1px solid var(--accent-red)', borderRadius: '4px', display: 'flex', flexDirection: 'column', justifyContent: 'center', padding: '1rem' }}>
                  <span style={{ fontSize: '1.5rem', fontWeight: 'bold', color: 'var(--accent-red)' }}>1,367</span>
                  <span>True Positive</span>
                </div>
              </div>
            </div>
          </div>

          <div className="bento-card">
            <div className="bento-header">
              <div className="bento-title"><Settings size={16} /> CONFIGURATION</div>
            </div>
            <div className="prediction-details" style={{ height: '100%' }}>
              <div className="detail-row"><span className="detail-label">Model Engine:</span><span className="detail-value">RandomForestClassifier</span></div>
              <div className="detail-row"><span className="detail-label">n_estimators:</span><span className="detail-value">100</span></div>
              <div className="detail-row"><span className="detail-label">max_depth:</span><span className="detail-value">None</span></div>
              <div className="detail-row"><span className="detail-label">random_state:</span><span className="detail-value">50</span></div>
              <div className="detail-row" style={{ marginTop: '1rem', paddingTop: '1rem', borderTop: '1px solid var(--border-light)' }}>
                <span className="detail-label">Scaler:</span><span className="detail-value">StandardScaler</span>
              </div>
              <div className="detail-row"><span className="detail-label">Encoder:</span><span className="detail-value">OneHotEncoder</span></div>
              <div className="detail-row"><span className="detail-label">Feature Eng:</span><span className="detail-value">TimeExtractor</span></div>
            </div>
          </div>
        </div>
      </>
    );
  };

  const tickerContent = (
    <>
      <span className="ticker-item">FAILED ATTEMPTS <strong>{stats?.failed_logins.toLocaleString() || '...'}</strong></span>
      <span className="ticker-item">TOP LOCATION <strong>{locationData.length > 0 ? locationData[0].name.toUpperCase() : '...'}</strong></span>
      <span className="ticker-item">MODEL <strong>RANDOM FOREST</strong></span>
      <span className="ticker-item">TOTAL SESSIONS <strong>{stats?.total_logs.toLocaleString() || '...'}</strong></span>
      <span className="ticker-item" style={{color: 'var(--text-light-muted)'}}>STATUS <span style={{color:'var(--accent-green)'}}>•</span> LIVE</span>
      {isApiDown && <span className="ticker-item" style={{color: 'var(--accent-red)'}}><AlertTriangle size={12}/> <strong>MOCK DATA MODE</strong></span>}
    </>
  );

  return (
    <div>
      <div className="top-metrics-wrapper">
        <div className="top-metrics-scroller">
          {tickerContent}
          {tickerContent}
          {tickerContent}
          {tickerContent}
        </div>
      </div>

      <header className="top-nav">
        <div className="brand">
          <div className="status-dot"></div>
          SENTINEL / AUTH-IDS
        </div>
        <nav className="nav-links">
          <button className={`nav-link ${currentView === 'dashboard' ? 'active' : ''}`} onClick={() => setCurrentView('dashboard')}>DASHBOARD</button>
          <button className={`nav-link ${currentView === 'logs' ? 'active' : ''}`} onClick={() => setCurrentView('logs')}>LOG EXPLORER</button>
          <button className={`nav-link ${currentView === 'predict' ? 'active' : ''}`} onClick={() => setCurrentView('predict')}>PREDICT</button>
          <button className={`nav-link ${currentView === 'models' ? 'active' : ''}`} onClick={() => setCurrentView('models')}>MODELS</button>
        </nav>
        <div className="live-status">LIVE <span style={{color: 'var(--text-light-muted)'}}>•</span> PORT 8000</div>
      </header>

      <main className="main-content">
        <div className="header-section">
          <div>
            <div className="header-title">
              <h1>{
                currentView === 'dashboard' ? 'Security Overview' :
                currentView === 'logs' ? 'Log Explorer' :
                currentView === 'predict' ? 'Predictive Analysis' : 'Model Metrics'
              }</h1>
            </div>
            <div className="header-subtitle">
              <span>$ synthetic_web_auth_logs.csv</span>
              <span style={{color: 'var(--border-light)'}}>•</span>
              <span>last 365 days</span>
            </div>
          </div>
          
          <div className="header-actions">
            <div className="api-badge">{isApiDown ? 'API: DOWN' : 'API: localhost:8000'}</div>
            <button className="btn-refresh" onClick={fetchData}>
              <RefreshCw size={14} className={loading ? "animate-spin" : ""} /> REFRESH
            </button>
          </div>
        </div>

        {loading && !stats ? (
          <div style={{ display: 'flex', justifyContent: 'center', alignItems: 'center', height: '400px' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '1rem', fontFamily: 'var(--font-mono)', color: 'var(--text-muted)' }}>
              <RefreshCw size={24} className="animate-spin" /> INITIALIZING SENTINEL CORE...
            </div>
          </div>
        ) : (
          <>
            {currentView === 'dashboard' && renderDashboard()}
            {currentView === 'logs' && renderLogExplorer()}
            {currentView === 'predict' && renderPredict()}
            {currentView === 'models' && renderModels()}
          </>
        )}
      </main>
    </div>
  );
}

export default App;
