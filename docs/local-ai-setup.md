# Local AI adviser setup

Astraeon can generate Customer Growth recommendations with a local Ollama model. No API key or per-request fee is required. Sales aggregates, customer segment counts, menu item names, and low-stock item names and quantities are sent only to the Ollama service running on the same machine as the API server. Customer names, email addresses, and phone numbers are not included.

1. Install Ollama from [ollama.com](https://ollama.com/download).
2. Download the configured model in a terminal: `ollama pull llama3.2:3b`.
3. Keep Ollama running on the API server. Its default address is `http://127.0.0.1:11434`.
4. The defaults are in `server/.env.example`. Override `OLLAMA_MODEL` or `OLLAMA_BASE_URL` in the server environment only if needed. The integration accepts loopback addresses only.
5. Sign in with a role that has `growth:read`, open Customers, and select **Generate AI ideas**.

If Ollama is unavailable, the existing database-backed recommendations continue to work. AI recommendations do not send messages, create promotions, change prices, or update inventory.
