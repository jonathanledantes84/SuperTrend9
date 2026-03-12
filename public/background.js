import { getBybitClient, fetchKlines, placeOrder } from './lib/bybit.js';
import { calculateSuperTrend } from './lib/indicators.js';

// This script runs in the background as a service worker
chrome.alarms.onAlarm.addListener(async (alarm) => {
  if (alarm.name === 'trading_alarm') {
    await runTradingLogic();
  }
});

async function runTradingLogic() {
  const settings = await chrome.storage.local.get(['apiKey', 'apiSecret', 'symbol', 'interval', 'period', 'multiplier', 'tradeAmount', 'isRunning']);
  
  if (!settings.isRunning || !settings.apiKey || !settings.apiSecret) return;

  try {
    const client = getBybitClient(settings.apiKey, settings.apiSecret);
    const klines = await fetchKlines(client, settings.symbol, settings.interval);
    const superTrend = calculateSuperTrend(klines, settings.period, settings.multiplier);
    
    const currentSignal = superTrend[superTrend.length - 1]?.direction;
    const prevSignal = superTrend[superTrend.length - 2]?.direction;

    if (currentSignal !== prevSignal) {
      const side = currentSignal === 'up' ? 'Buy' : 'Sell';
      const price = klines[klines.length - 1].close;
      const qty = (parseFloat(settings.tradeAmount) / price).toFixed(6);

      const order = await placeOrder(client, settings.symbol, side, qty);
      
      // Save trade to history
      const { trades = [] } = await chrome.storage.local.get('trades');
      const newTrade = {
        id: order.orderId,
        time: Date.now(),
        symbol: settings.symbol,
        side,
        price,
        qty,
        status: 'Filled',
      };
      await chrome.storage.local.set({ trades: [newTrade, ...trades].slice(0, 50) });

      // Notify user
      chrome.notifications.create({
        type: 'basic',
        iconUrl: 'icon128.png',
        title: `Trade Executed: ${side}`,
        message: `${side} ${qty} ${settings.symbol} at ${price}`,
        priority: 2
      });
    }
  } catch (error) {
    console.error('Background trading error:', error);
  }
}
