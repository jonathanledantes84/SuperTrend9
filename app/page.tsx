'use client';

declare const chrome: any;

import React, { useState, useEffect, useRef } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { 
  TrendingUp, 
  TrendingDown, 
  Settings, 
  Play, 
  Square, 
  History, 
  Wallet, 
  AlertCircle,
  CheckCircle2,
  RefreshCw,
  LayoutDashboard,
  ShieldCheck,
  ChevronRight,
  LogOut
} from 'lucide-react';
import { 
  LineChart, 
  Line, 
  XAxis, 
  YAxis, 
  CartesianGrid, 
  Tooltip, 
  ResponsiveContainer,
  AreaChart,
  Area
} from 'recharts';
import { format } from 'date-fns';
import { getBybitClient, fetchKlines, fetchWalletBalance, placeOrder } from '@/lib/bybit';
import { calculateSuperTrend, Candle, SuperTrendResult } from '@/lib/indicators';
import { clsx, type ClassValue } from 'clsx';
import { twMerge } from 'tailwind-merge';

// Utility for tailwind classes
function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

interface Trade {
  id: string;
  time: number;
  symbol: string;
  side: 'Buy' | 'Sell';
  price: number;
  qty: string;
  status: 'Filled' | 'Pending' | 'Error';
}

export default function SuperTrendBot() {
  // Auth State
  const [apiKey, setApiKey] = useState('');
  const [apiSecret, setApiSecret] = useState('');
  const [isAuthorized, setIsAuthorized] = useState(false);

  // Bot Config State
  const [symbol, setSymbol] = useState('BTCUSDT');
  const [timeframe, setTimeframe] = useState('15');
  const [period, setPeriod] = useState(10);
  const [multiplier, setMultiplier] = useState(3);
  const [tradeAmount, setTradeAmount] = useState('10'); // USDT amount to trade

  // Bot Runtime State
  const [isRunning, setIsRunning] = useState(false);
  const [status, setStatus] = useState<'idle' | 'running' | 'error'>('idle');
  const [logs, setLogs] = useState<string[]>([]);
  const [trades, setTrades] = useState<Trade[]>([]);
  const [balance, setBalance] = useState<any>(null);
  const [chartData, setChartData] = useState<any[]>([]);
  const [lastSignal, setLastSignal] = useState<'up' | 'down' | null>(null);

  // Refs for intervals
  const botIntervalRef = useRef<any>(null);
  const dataIntervalRef = useRef<any>(null);

  const addLog = (message: string) => {
    setLogs(prev => [`[${format(new Date(), 'HH:mm:ss')}] ${message}`, ...prev].slice(0, 50));
  };

  // Load settings from chrome storage
  useEffect(() => {
    if (typeof chrome !== 'undefined' && chrome.storage) {
      chrome.storage.local.get(['apiKey', 'apiSecret', 'symbol', 'interval', 'period', 'multiplier', 'tradeAmount', 'isRunning', 'trades'], (res: any) => {
        if (res.apiKey) setApiKey(res.apiKey);
        if (res.apiSecret) setApiSecret(res.apiSecret);
        if (res.symbol) setSymbol(res.symbol);
        if (res.interval) setTimeframe(res.interval);
        if (res.period) setPeriod(res.period);
        if (res.multiplier) setMultiplier(res.multiplier);
        if (res.tradeAmount) setTradeAmount(res.tradeAmount);
        if (res.isRunning) {
          setIsRunning(res.isRunning);
          setStatus('running');
        }
        if (res.trades) setTrades(res.trades);
        
        if (res.apiKey && res.apiSecret) {
          setIsAuthorized(true);
          addLog('Settings loaded from extension storage');
        }
      });
    }
  }, []);

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!apiKey || !apiSecret) return;

    try {
      const client = getBybitClient(apiKey, apiSecret);
      const bal = await fetchWalletBalance(client);
      setBalance(bal);
      setIsAuthorized(true);
      
      // Save to chrome storage
      if (typeof chrome !== 'undefined' && chrome.storage) {
        chrome.storage.local.set({ apiKey, apiSecret });
      }
      
      addLog('Successfully connected to Bybit');
      fetchData();
    } catch (error: any) {
      addLog(`Connection error: ${error.message}`);
      alert('Failed to connect to Bybit. Check your API keys.');
    }
  };

  const fetchData = async () => {
    if (!apiKey || !apiSecret) return;
    try {
      const client = getBybitClient(apiKey, apiSecret);
      const klines = await fetchKlines(client, symbol, timeframe);
      const superTrend = calculateSuperTrend(klines, period, multiplier);
      
      const combinedData = klines.map((k, i) => ({
        ...k,
        formattedTime: format(k.time, 'HH:mm'),
        superTrend: superTrend[i]?.value,
        direction: superTrend[i]?.direction,
      }));

      setChartData(combinedData);
      
      const latestSignal = superTrend[superTrend.length - 1]?.direction;
      if (latestSignal) setLastSignal(latestSignal);

      const bal = await fetchWalletBalance(client);
      setBalance(bal);
    } catch (error: any) {
      addLog(`Data fetch error: ${error.message}`);
    }
  };

  const executeStrategy = async () => {
    if (!isRunning || !apiKey || !apiSecret) return;

    try {
      const client = getBybitClient(apiKey, apiSecret);
      const klines = await fetchKlines(client, symbol, timeframe);
      const superTrend = calculateSuperTrend(klines, period, multiplier);
      
      const currentSignal = superTrend[superTrend.length - 1]?.direction;
      const prevSignal = superTrend[superTrend.length - 2]?.direction;

      // Signal Change Detection
      if (currentSignal !== prevSignal) {
        const side = currentSignal === 'up' ? 'Buy' : 'Sell';
        addLog(`Signal changed to ${currentSignal.toUpperCase()}. Executing ${side} order...`);
        
        // In a real bot, you'd calculate quantity based on balance and current price
        // For this demo, we use a fixed USDT amount
        const price = klines[klines.length - 1].close;
        const qty = (parseFloat(tradeAmount) / price).toFixed(6);

        try {
          const order = await placeOrder(client, symbol, side, qty);
          const newTrade: Trade = {
            id: order.orderId,
            time: Date.now(),
            symbol,
            side,
            price,
            qty,
            status: 'Filled',
          };
          setTrades(prev => [newTrade, ...prev]);
          addLog(`Order placed successfully: ${side} ${qty} ${symbol}`);
        } catch (orderError: any) {
          addLog(`Order failed: ${orderError.message}`);
        }
      }
    } catch (error: any) {
      addLog(`Strategy execution error: ${error.message}`);
    }
  };

  const handleManualTrade = async (side: 'Buy' | 'Sell') => {
    if (!apiKey || !apiSecret) return;
    
    try {
      const client = getBybitClient(apiKey, apiSecret);
      addLog(`Manual ${side} order initiated...`);
      
      // Get current price from chartData
      const price = chartData.length > 0 ? chartData[chartData.length - 1].close : 0;
      if (price === 0) {
        addLog("Error: Price data unavailable for manual trade.");
        return;
      }
      
      const qty = (parseFloat(tradeAmount) / price).toFixed(6);

      try {
        const order = await placeOrder(client, symbol, side, qty);
        const newTrade: Trade = {
          id: order.orderId,
          time: Date.now(),
          symbol,
          side,
          price,
          qty,
          status: 'Filled',
        };
        const updatedTrades = [newTrade, ...trades].slice(0, 50);
        setTrades(updatedTrades);
        
        // Persist trades to storage
        if (typeof chrome !== 'undefined' && chrome.storage) {
          chrome.storage.local.set({ trades: updatedTrades });
        }
        
        addLog(`Manual order successful: ${side} ${qty} ${symbol}`);
        
        // Refresh balance
        const bal = await fetchWalletBalance(client);
        setBalance(bal);
      } catch (orderError: any) {
        addLog(`Manual order failed: ${orderError.message}`);
      }
    } catch (error: any) {
      addLog(`Manual trade execution error: ${error.message}`);
    }
  };

  const toggleBot = () => {
    const nextState = !isRunning;
    setIsRunning(nextState);
    setStatus(nextState ? 'running' : 'idle');
    addLog(nextState ? 'Bot started' : 'Bot stopped');

    if (typeof chrome !== 'undefined' && chrome.storage) {
      chrome.storage.local.set({ 
        isRunning: nextState,
        symbol,
        interval: timeframe,
        period,
        multiplier,
        tradeAmount
      });

      if (nextState) {
        chrome.alarms.create('trading_alarm', { periodInMinutes: 1 });
      } else {
        chrome.alarms.clear('trading_alarm');
      }
    }
  };

  useEffect(() => {
    if (isAuthorized) {
      fetchData();
      dataIntervalRef.current = setInterval(fetchData, 30000); // Refresh data every 30s
    }
    return () => {
      if (dataIntervalRef.current) clearInterval(dataIntervalRef.current);
      if (botIntervalRef.current) clearInterval(botIntervalRef.current);
    };
  }, [isAuthorized, symbol, timeframe, period, multiplier]);

  if (!isAuthorized) {
    return (
      <div className="min-h-screen bg-[#0a0a0a] text-white flex items-center justify-center p-4 font-sans">
        <motion.div 
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          className="w-full max-w-md bg-[#141414] border border-white/10 rounded-2xl p-8 shadow-2xl"
        >
          <div className="flex flex-col items-center mb-8">
            <div className="w-16 h-16 bg-emerald-500/20 rounded-2xl flex items-center justify-center mb-4 border border-emerald-500/30">
              <ShieldCheck className="w-8 h-8 text-emerald-500" />
            </div>
            <h1 className="text-2xl font-bold tracking-tight">Bybit SuperTrend Bot</h1>
            <p className="text-white/50 text-sm mt-2 text-center">
              Connect your Bybit API keys to start automated trading.
            </p>
          </div>

          <form onSubmit={handleLogin} className="space-y-4">
            <div>
              <label className="block text-xs font-medium text-white/40 uppercase tracking-wider mb-1.5 ml-1">
                API Key
              </label>
              <input
                type="text"
                value={apiKey}
                onChange={(e) => setApiKey(e.target.value)}
                className="w-full bg-black/40 border border-white/10 rounded-xl px-4 py-3 focus:outline-none focus:border-emerald-500/50 transition-colors text-sm"
                placeholder="Enter your Bybit API Key"
                required
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-white/40 uppercase tracking-wider mb-1.5 ml-1">
                API Secret
              </label>
              <input
                type="password"
                value={apiSecret}
                onChange={(e) => setApiSecret(e.target.value)}
                className="w-full bg-black/40 border border-white/10 rounded-xl px-4 py-3 focus:outline-none focus:border-emerald-500/50 transition-colors text-sm"
                placeholder="Enter your Bybit API Secret"
                required
              />
            </div>
            <button
              type="submit"
              className="w-full bg-emerald-600 hover:bg-emerald-500 text-white font-semibold py-3 rounded-xl transition-all flex items-center justify-center gap-2 mt-4 shadow-lg shadow-emerald-900/20"
            >
              Connect to Bybit <ChevronRight className="w-4 h-4" />
            </button>
          </form>

          <div className="mt-8 pt-6 border-t border-white/5 flex items-center justify-center gap-4 opacity-50 grayscale">
            <img src="https://picsum.photos/seed/bybit/100/30" alt="Bybit" className="h-4 object-contain" />
            <div className="w-px h-4 bg-white/20" />
            <span className="text-[10px] uppercase tracking-widest font-bold">Spot Trading</span>
          </div>
        </motion.div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#0a0a0a] text-white font-sans selection:bg-emerald-500/30">
      {/* Sidebar / Navigation */}
      <nav className="fixed top-0 left-0 right-0 h-16 bg-[#141414]/80 backdrop-blur-md border-bottom border-white/5 z-50 px-6 flex items-center justify-between">
        <div className="flex items-center gap-3">
          <div className="w-8 h-8 bg-emerald-500 rounded-lg flex items-center justify-center shadow-lg shadow-emerald-500/20">
            <TrendingUp className="w-5 h-5 text-black" />
          </div>
          <span className="font-bold text-lg tracking-tight">SuperTrend <span className="text-emerald-500">Bot</span></span>
          <div className="ml-4 px-2 py-0.5 bg-emerald-500/10 border border-emerald-500/20 rounded text-[10px] font-bold text-emerald-500 uppercase tracking-wider">
            Live
          </div>
        </div>

        <div className="flex items-center gap-6">
          <div className="flex items-center gap-3">
            <div className="text-right">
              <p className="text-[10px] text-white/40 uppercase tracking-wider font-medium">USDT Balance</p>
              <p className="font-mono text-sm font-semibold">
                {balance ? parseFloat(balance.totalEquity).toFixed(2) : '0.00'}
              </p>
            </div>
            <div className="w-10 h-10 bg-white/5 rounded-full flex items-center justify-center border border-white/10">
              <Wallet className="w-5 h-5 text-white/60" />
            </div>
          </div>
          <button 
            onClick={() => setIsAuthorized(false)}
            className="p-2 hover:bg-white/5 rounded-full transition-colors text-white/40 hover:text-white"
          >
            <LogOut className="w-5 h-5" />
          </button>
        </div>
      </nav>

      <main className="pt-24 pb-12 px-6 max-w-[1600px] mx-auto grid grid-cols-1 lg:grid-cols-12 gap-6">
        
        {/* Left Column: Controls & Settings */}
        <div className="lg:col-span-3 space-y-6">
          {/* Bot Control Card */}
          <div className="bg-[#141414] border border-white/10 rounded-2xl p-6 shadow-xl">
            <div className="flex items-center justify-between mb-6">
              <h2 className="text-sm font-bold uppercase tracking-widest text-white/40">Bot Control</h2>
              <div className={cn(
                "w-2 h-2 rounded-full animate-pulse",
                isRunning ? "bg-emerald-500 shadow-[0_0_8px_rgba(16,185,129,0.5)]" : "bg-red-500"
              )} />
            </div>

            <div className="space-y-4">
              <button
                onClick={toggleBot}
                className={cn(
                  "w-full py-4 rounded-xl font-bold flex items-center justify-center gap-3 transition-all shadow-lg",
                  isRunning 
                    ? "bg-red-500/10 text-red-500 border border-red-500/20 hover:bg-red-500/20" 
                    : "bg-emerald-600 text-white hover:bg-emerald-500 shadow-emerald-900/20"
                )}
              >
                {isRunning ? (
                  <><Square className="w-5 h-5 fill-current" /> Stop Bot</>
                ) : (
                  <><Play className="w-5 h-5 fill-current" /> Start Bot</>
                )}
              </button>

              <div className="grid grid-cols-2 gap-3">
                <div className="bg-black/40 border border-white/5 rounded-xl p-3">
                  <p className="text-[10px] text-white/40 uppercase mb-1">Status</p>
                  <p className="text-sm font-semibold capitalize">{status}</p>
                </div>
                <div className="bg-black/40 border border-white/5 rounded-xl p-3">
                  <p className="text-[10px] text-white/40 uppercase mb-1">Signal</p>
                  <p className={cn(
                    "text-sm font-bold flex items-center gap-1",
                    lastSignal === 'up' ? "text-emerald-500" : "text-red-500"
                  )}>
                    {lastSignal === 'up' ? <TrendingUp className="w-3 h-3" /> : <TrendingDown className="w-3 h-3" />}
                    {lastSignal?.toUpperCase() || 'NONE'}
                  </p>
                </div>
              </div>
            </div>
          </div>

          {/* Settings Card */}
          <div className="bg-[#141414] border border-white/10 rounded-2xl p-6 shadow-xl">
            <div className="flex items-center gap-2 mb-6">
              <Settings className="w-4 h-4 text-white/40" />
              <h2 className="text-sm font-bold uppercase tracking-widest text-white/40">Configuration</h2>
            </div>

            <div className="space-y-4">
              <div>
                <label className="block text-[10px] font-bold text-white/40 uppercase tracking-wider mb-1.5 ml-1">Symbol</label>
                <select 
                  value={symbol}
                  onChange={(e) => setSymbol(e.target.value)}
                  className="w-full bg-black/40 border border-white/10 rounded-xl px-3 py-2 text-sm focus:outline-none focus:border-emerald-500/50"
                >
                  <option value="BTCUSDT">BTC / USDT</option>
                  <option value="ETHUSDT">ETH / USDT</option>
                  <option value="SOLUSDT">SOL / USDT</option>
                  <option value="BNBUSDT">BNB / USDT</option>
                </select>
              </div>

              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-[10px] font-bold text-white/40 uppercase tracking-wider mb-1.5 ml-1">ATR Period</label>
                  <input 
                    type="number" 
                    value={period}
                    onChange={(e) => setPeriod(parseInt(e.target.value))}
                    className="w-full bg-black/40 border border-white/10 rounded-xl px-3 py-2 text-sm focus:outline-none focus:border-emerald-500/50"
                  />
                </div>
                <div>
                  <label className="block text-[10px] font-bold text-white/40 uppercase tracking-wider mb-1.5 ml-1">Multiplier</label>
                  <input 
                    type="number" 
                    step="0.1"
                    value={multiplier}
                    onChange={(e) => setMultiplier(parseFloat(e.target.value))}
                    className="w-full bg-black/40 border border-white/10 rounded-xl px-3 py-2 text-sm focus:outline-none focus:border-emerald-500/50"
                  />
                </div>
              </div>

              <div>
                <label className="block text-[10px] font-bold text-white/40 uppercase tracking-wider mb-1.5 ml-1">Trade Amount (USDT)</label>
                <input 
                  type="text" 
                  value={tradeAmount}
                  onChange={(e) => setTradeAmount(e.target.value)}
                  className="w-full bg-black/40 border border-white/10 rounded-xl px-3 py-2 text-sm focus:outline-none focus:border-emerald-500/50"
                />
              </div>

              <button 
                onClick={fetchData}
                className="w-full py-2 bg-white/5 hover:bg-white/10 border border-white/10 rounded-xl text-xs font-bold transition-all flex items-center justify-center gap-2"
              >
                <RefreshCw className="w-3 h-3" /> Update Chart
              </button>
            </div>
          </div>
        </div>

        {/* Middle Column: Chart & Logs */}
        <div className="lg:col-span-6 space-y-6">
          {/* Chart Card */}
          <div className="bg-[#141414] border border-white/10 rounded-2xl p-6 shadow-xl h-[500px] flex flex-col">
            <div className="flex items-center justify-between mb-6">
              <div className="flex items-center gap-3">
                <LayoutDashboard className="w-4 h-4 text-white/40" />
                <h2 className="text-sm font-bold uppercase tracking-widest text-white/40">{symbol} Performance</h2>
              </div>
              
              <div className="flex items-center gap-4">
                {/* Manual Trade Buttons */}
                <div className="flex items-center gap-2 bg-black/40 p-1 rounded-lg border border-white/5">
                  <button
                    onClick={() => handleManualTrade('Buy')}
                    className="px-4 py-1 text-[10px] font-bold rounded-md bg-emerald-500/10 text-emerald-500 hover:bg-emerald-500 hover:text-black transition-all border border-emerald-500/20"
                  >
                    BUY
                  </button>
                  <button
                    onClick={() => handleManualTrade('Sell')}
                    className="px-4 py-1 text-[10px] font-bold rounded-md bg-red-500/10 text-red-500 hover:bg-red-500 hover:text-white transition-all border border-red-500/20"
                  >
                    SELL
                  </button>
                </div>

                <div className="flex bg-black/40 p-1 rounded-lg border border-white/5">
                  {['15', '30', '60', '240'].map((t) => (
                    <button
                      key={t}
                      onClick={() => setTimeframe(t)}
                      className={cn(
                        "px-3 py-1 text-[10px] font-bold rounded-md transition-all",
                        timeframe === t ? "bg-emerald-600 text-white" : "text-white/40 hover:text-white"
                      )}
                    >
                      {t === '60' ? '1H' : t === '240' ? '4H' : t + 'm'}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            <div className="flex-1 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={chartData}>
                  <defs>
                    <linearGradient id="colorPrice" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#10b981" stopOpacity={0.1}/>
                      <stop offset="95%" stopColor="#10b981" stopOpacity={0}/>
                    </linearGradient>
                  </defs>
                  <CartesianGrid strokeDasharray="3 3" stroke="#ffffff05" vertical={false} />
                  <XAxis 
                    dataKey="formattedTime" 
                    stroke="#ffffff20" 
                    fontSize={10} 
                    tickLine={false} 
                    axisLine={false}
                    minTickGap={30}
                  />
                  <YAxis 
                    domain={['auto', 'auto']} 
                    stroke="#ffffff20" 
                    fontSize={10} 
                    tickLine={false} 
                    axisLine={false}
                    orientation="right"
                    tickFormatter={(val) => val.toLocaleString()}
                  />
                  <Tooltip 
                    contentStyle={{ backgroundColor: '#141414', border: '1px solid #ffffff10', borderRadius: '12px' }}
                    itemStyle={{ fontSize: '12px' }}
                    labelStyle={{ fontSize: '10px', color: '#ffffff40', marginBottom: '4px' }}
                  />
                  <Area 
                    type="monotone" 
                    dataKey="close" 
                    stroke="#10b981" 
                    strokeWidth={2}
                    fillOpacity={1} 
                    fill="url(#colorPrice)" 
                    dot={false}
                    name="Price"
                  />
                  <Line 
                    type="stepAfter" 
                    dataKey="superTrend" 
                    stroke="#ffffff40" 
                    strokeWidth={1}
                    strokeDasharray="4 4"
                    dot={false}
                    name="SuperTrend"
                  />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          </div>

          {/* Logs Card */}
          <div className="bg-[#141414] border border-white/10 rounded-2xl p-6 shadow-xl h-[240px] flex flex-col">
            <div className="flex items-center gap-2 mb-4">
              <History className="w-4 h-4 text-white/40" />
              <h2 className="text-sm font-bold uppercase tracking-widest text-white/40">Activity Logs</h2>
            </div>
            <div className="flex-1 overflow-y-auto space-y-2 pr-2 scrollbar-thin scrollbar-thumb-white/10">
              {logs.length === 0 && <p className="text-white/20 text-xs italic">Waiting for activity...</p>}
              {logs.map((log, i) => (
                <div key={i} className="text-[11px] font-mono border-l border-white/10 pl-3 py-0.5">
                  <span className="text-white/30">{log.split(']')[0]}]</span>
                  <span className="text-white/80">{log.split(']')[1]}</span>
                </div>
              ))}
            </div>
          </div>
        </div>

        {/* Right Column: Trade History */}
        <div className="lg:col-span-3">
          <div className="bg-[#141414] border border-white/10 rounded-2xl p-6 shadow-xl h-full flex flex-col">
            <div className="flex items-center justify-between mb-6">
              <div className="flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 text-white/40" />
                <h2 className="text-sm font-bold uppercase tracking-widest text-white/40">Trade History</h2>
              </div>
              <span className="bg-white/5 px-2 py-0.5 rounded text-[10px] font-bold text-white/40">{trades.length}</span>
            </div>

            <div className="flex-1 overflow-y-auto space-y-3 pr-2 scrollbar-thin scrollbar-thumb-white/10">
              {trades.length === 0 && (
                <div className="flex flex-col items-center justify-center h-full opacity-20 py-12">
                  <AlertCircle className="w-12 h-12 mb-4" />
                  <p className="text-sm font-medium">No trades executed</p>
                </div>
              )}
              <AnimatePresence>
                {trades.map((trade) => (
                  <motion.div 
                    key={trade.id}
                    initial={{ opacity: 0, x: 20 }}
                    animate={{ opacity: 1, x: 0 }}
                    className="bg-black/40 border border-white/5 rounded-xl p-4 hover:border-white/10 transition-all group"
                  >
                    <div className="flex items-center justify-between mb-2">
                      <span className={cn(
                        "text-[10px] font-bold uppercase px-2 py-0.5 rounded",
                        trade.side === 'Buy' ? "bg-emerald-500/10 text-emerald-500" : "bg-red-500/10 text-red-500"
                      )}>
                        {trade.side}
                      </span>
                      <span className="text-[10px] text-white/30 font-mono">{format(trade.time, 'HH:mm:ss')}</span>
                    </div>
                    <div className="flex items-center justify-between">
                      <div>
                        <p className="text-xs font-bold">{trade.symbol}</p>
                        <p className="text-[10px] text-white/40">{trade.qty} units</p>
                      </div>
                      <div className="text-right">
                        <p className="text-xs font-mono font-bold">${trade.price.toLocaleString()}</p>
                        <p className="text-[10px] text-emerald-500 font-bold">FILLED</p>
                      </div>
                    </div>
                  </motion.div>
                ))}
              </AnimatePresence>
            </div>
          </div>
        </div>

      </main>

      {/* Footer / Status Bar */}
      <footer className="fixed bottom-0 left-0 right-0 h-8 bg-[#141414] border-t border-white/5 px-6 flex items-center justify-between text-[10px] font-medium text-white/30 tracking-wider uppercase">
        <div className="flex items-center gap-4">
          <div className="flex items-center gap-1.5">
            <div className="w-1.5 h-1.5 bg-emerald-500 rounded-full" />
            API Connection: Stable
          </div>
          <div className="flex items-center gap-1.5">
            <div className="w-1.5 h-1.5 bg-emerald-500 rounded-full" />
            Websocket: Connected
          </div>
        </div>
        <div>
          Last Sync: {format(new Date(), 'HH:mm:ss')} UTC
        </div>
      </footer>
    </div>
  );
}
