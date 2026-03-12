const BASE_URL = 'https://api.bybit.com';

async function sign(secret, message) {
  const encoder = new TextEncoder();
  const keyData = encoder.encode(secret);
  const msgData = encoder.encode(message);
  const key = await crypto.subtle.importKey(
    'raw',
    keyData,
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign']
  );
  const signature = await crypto.subtle.sign('HMAC', key, msgData);
  return Array.from(new Uint8Array(signature))
    .map(b => b.toString(16).padStart(2, '0'))
    .join('');
}

export function getBybitClient(apiKey, apiSecret) {
  return { apiKey, apiSecret };
}

export async function fetchKlines(client, symbol, interval = '15', limit = 200) {
  const url = `${BASE_URL}/v5/market/kline?category=spot&symbol=${symbol}&interval=${interval}&limit=${limit}`;
  const response = await fetch(url);
  const data = await response.json();

  if (data.retCode !== 0) {
    throw new Error(data.retMsg);
  }

  return data.result.list.map((item) => ({
    time: parseInt(item[0]),
    open: parseFloat(item[1]),
    high: parseFloat(item[2]),
    low: parseFloat(item[3]),
    close: parseFloat(item[4]),
    volume: parseFloat(item[5]),
  })).reverse();
}

export async function placeOrder(client, symbol, side, qty, type = 'Market') {
  const timestamp = Date.now().toString();
  const recvWindow = '5000';
  const payload = JSON.stringify({
    category: 'spot',
    symbol,
    side,
    orderType: type,
    qty,
  });

  const message = timestamp + client.apiKey + recvWindow + payload;
  const signature = await sign(client.apiSecret, message);

  const response = await fetch(`${BASE_URL}/v5/order/create`, {
    method: 'POST',
    headers: {
      'X-BIP-API-KEY': client.apiKey,
      'X-BIP-API-SIGN': signature,
      'X-BIP-API-TIMESTAMP': timestamp,
      'X-BIP-API-RECV-WINDOW': recvWindow,
      'Content-Type': 'application/json',
    },
    body: payload,
  });

  const data = await response.json();
  if (data.retCode !== 0) {
    throw new Error(data.retMsg);
  }

  return data.result;
}
