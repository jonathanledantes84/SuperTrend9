import { RestClientV5 } from 'bybit-api';

export function getBybitClient(apiKey: string, apiSecret: string) {
  return new RestClientV5({
    key: apiKey,
    secret: apiSecret,
    testnet: false, // Set to true for testing if needed
  });
}

export async function fetchKlines(client: RestClientV5, symbol: string, interval: any = '15', limit: number = 200) {
  try {
    const response = await client.getKline({
      category: 'spot',
      symbol,
      interval,
      limit,
    });

    if (response.retCode !== 0) {
      throw new Error(response.retMsg);
    }

    return response.result.list.map((item: any) => ({
      time: parseInt(item[0]),
      open: parseFloat(item[1]),
      high: parseFloat(item[2]),
      low: parseFloat(item[3]),
      close: parseFloat(item[4]),
      volume: parseFloat(item[5]),
    })).reverse();
  } catch (error) {
    console.error('Error fetching klines:', error);
    throw error;
  }
}

export async function fetchWalletBalance(client: RestClientV5) {
  try {
    const response = await client.getWalletBalance({
      accountType: 'UNIFIED',
      coin: 'USDT',
    });

    if (response.retCode !== 0) {
      // Try 'SPOT' if 'UNIFIED' fails
      const spotResponse = await client.getWalletBalance({
        accountType: 'SPOT',
        coin: 'USDT',
      });
      if (spotResponse.retCode !== 0) throw new Error(spotResponse.retMsg);
      return spotResponse.result.list[0];
    }

    return response.result.list[0];
  } catch (error) {
    console.error('Error fetching balance:', error);
    throw error;
  }
}

export async function placeOrder(
  client: RestClientV5,
  symbol: string,
  side: 'Buy' | 'Sell',
  qty: string,
  type: 'Market' | 'Limit' = 'Market'
) {
  try {
    const response = await client.submitOrder({
      category: 'spot',
      symbol,
      side,
      orderType: type,
      qty,
    });

    if (response.retCode !== 0) {
      throw new Error(response.retMsg);
    }

    return response.result;
  } catch (error) {
    console.error('Error placing order:', error);
    throw error;
  }
}
