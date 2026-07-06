// server.js
// Facebook Messenger <-> Claude AI chatbot
// -----------------------------------------
// This server does 3 jobs:
// 1. Verifies itself with Facebook (webhook handshake)
// 2. Receives customer messages from Facebook
// 3. Asks Claude for a reply, then sends that reply back to the customer

const express = require("express");
const app = express();
app.use(express.json());

// ---- CONFIG (comes from environment variables, set these on your host) ----
const VERIFY_TOKEN = process.env.VERIFY_TOKEN;         // a password you make up, used only for FB setup
const PAGE_ACCESS_TOKEN = process.env.PAGE_ACCESS_TOKEN; // from your Facebook App
const ANTHROPIC_API_KEY = process.env.ANTHROPIC_API_KEY; // from console.anthropic.com

// ---- Your business info: EDIT THIS to describe your shop ----
const SYSTEM_PROMPT = `You are a friendly, helpful customer service assistant for [YOUR STORE NAME], an online e-commerce store selling [WHAT YOU SELL].
Answer questions about products, shipping, returns, and orders in a warm, concise way.
If you don't know something specific (like a real-time order status), tell the customer you'll have a team member follow up.
Keep replies short and conversational — this is a chat app, not an email.`;

// ------------------------------------------------------------------
// 1. Webhook verification (Facebook calls this once when you set up)
// ------------------------------------------------------------------
app.get("/webhook", (req, res) => {
  const mode = req.query["hub.mode"];
  const token = req.query["hub.verify_token"];
  const challenge = req.query["hub.challenge"];

  if (mode === "subscribe" && token === VERIFY_TOKEN) {
    console.log("Webhook verified!");
    res.status(200).send(challenge);
  } else {
    res.sendStatus(403);
  }
});

// ------------------------------------------------------------------
// 2. Receiving messages from Facebook
// ------------------------------------------------------------------
app.post("/webhook", async (req, res) => {
  const body = req.body;

  if (body.object === "page") {
    for (const entry of body.entry) {
      const event = entry.messaging[0];
      const senderId = event.sender.id;

      if (event.message && event.message.text) {
        const userText = event.message.text;
        try {
          const reply = await askClaude(userText);
          await sendMessage(senderId, reply);
        } catch (err) {
          console.error("Error handling message:", err);
          await sendMessage(senderId, "Sorry, something went wrong on our end — a team member will follow up shortly!");
        }
      }
    }
    res.status(200).send("EVENT_RECEIVED");
  } else {
    res.sendStatus(404);
  }
});

// ------------------------------------------------------------------
// 3. Ask Claude for a reply
// ------------------------------------------------------------------
async function askClaude(userText) {
  const response = await fetch("https://api.anthropic.com/v1/messages", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "x-api-key": ANTHROPIC_API_KEY,
      "anthropic-version": "2023-06-01",
    },
    body: JSON.stringify({
      model: "claude-sonnet-4-6",
      max_tokens: 500,
      system: SYSTEM_PROMPT,
      messages: [{ role: "user", content: userText }],
    }),
  });

  const data = await response.json();

  if (data.error) {
    console.error("Claude API error:", data.error);
    return "Sorry, I'm having trouble responding right now. Please try again in a moment.";
  }

  return data.content[0].text;
}

// ------------------------------------------------------------------
// 4. Send the reply back through Messenger
// ------------------------------------------------------------------
async function sendMessage(senderId, text) {
  const url = `https://graph.facebook.com/v21.0/me/messages?access_token=${PAGE_ACCESS_TOKEN}`;

  await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      recipient: { id: senderId },
      message: { text: text },
    }),
  });
}

// ------------------------------------------------------------------
const PORT = process.env.PORT || 3000;
app.listen(PORT, () => console.log(`Server running on port ${PORT}`));
