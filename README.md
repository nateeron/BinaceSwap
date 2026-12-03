# Binance XRP Cross Margin Markets

React + Vite market dashboard for XRP-related pairs eligible for Binance Cross Margin. Cross Margin pair eligibility is retrieved from Binance's signed GET /sapi/v1/margin/allPairs market-data endpoint. Public Binance ticker and kline APIs supply price and chart history.

## Configure a read-only API key

Copy .env.example to .env and set BINANCE_API_KEY and BINANCE_API_SECRET. Create a dedicated Binance API key with read permissions only; do not enable trading or withdrawals. The secret is used only by the local Node proxy and is never sent to the browser bundle.

## Start the app

Run npm install, then npm run dev. The command starts the local margin-pair proxy and Vite together. If port 5173 is already in use, Vite chooses the next available port.

The chart still uses public spot klines for the same market symbols. Only pairs returned as tradable in Cross Margin and allowed in both directions are listed. The combined chat view compares the 24-hour growth of selected pairs as a watchlist; it does not place orders. Chat messages remain a UI preview.
