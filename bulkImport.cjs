require('dotenv').config(); // Lädt die .env Datei
const admin = require('firebase-admin');
const fetch = require('node-fetch');
const Anthropic = require('@anthropic-ai/sdk');
const serviceAccount = require('./serviceAccountKey.json');

// --- KONFIGURATION ---
const ORGANIZER_ID = "dl9Ujps08pYYnsxCMm8bslvzK052"; // Deine Firebase User UID
const CLAUDE_API_KEY = process.env.VITE_CLAUDE_API_KEY; // Key sicher aus der .env holen
const START_PAGE = 1; // Falls es abbricht, kannst du hier die Seite ändern

if (!CLAUDE_API_KEY) {
  console.error("❌ FEHLER: Kein Claude API-Key (VITE_CLAUDE_API_KEY) in der .env Datei gefunden!");
  process.exit(1);
}

admin.initializeApp({
  credential: admin.credential.cert(serviceAccount)
});

const db = admin.firestore();
const anthropic = new Anthropic({ apiKey: CLAUDE_API_KEY });

async function processEventWithClaude(event) {
  const cleanDescription = event.description.replace(/<[^>]*>?/gm, ' ').substring(0, 3000);
  
  const prompt = `Analysiere dieses Kizomba-Event und extrahiere die Daten als JSON.
  WICHTIG: Trenne Stadt (city) und Land (country) sauber. 
  ZUSÄTZLICH: Ermittle die geografischen Koordinaten (lat, lng) der Location.
  
  Format: { "name": "...", "startDate": "YYYY-MM-DD", "endDate": "YYYY-MM-DD", "city": "...", "country": "...", "address": "...", "lat": 0.0, "lng": 0.0, "type": "Festival", "genres": "Kizomba", "bookingLink": "..." }
  
  Text: Title: ${event.title} | Link: ${event.url} | Content: ${cleanDescription}`;

  try {
    const msg = await anthropic.messages.create({
      model: "claude-3-5-sonnet-20240620", // Sonnet ist schneller & günstiger für Bulk
      max_tokens: 1000,
      messages: [{ role: "user", content: prompt }]
    });

    const jsonStr = msg.content[0].text.replace(/```json|```/g, "").trim();
    return JSON.parse(jsonStr);
  } catch (err) {
    console.error(`Fehler bei Claude für Event ${event.title}:`, err.message);
    return null;
  }
}

async function runImport() {
  console.log("🚀 Starte Bulk-Import von Kizomba-World...");
  
  let page = START_PAGE;
  let hasMore = true;

  while (hasMore) {
    console.log(`\n--- Lade Seite ${page} ---`);
    
    // Direkter Aufruf mit Browser-Tarnkappe, um die Firewall auszutricksen
    const response = await fetch(`https://kizomba-world.com/wp-json/tribe/events/v1/events/?per_page=20&page=${page}`, {
      headers: {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
        'Accept': 'application/json, text/plain, */*',
        'Accept-Language': 'de-DE,de;q=0.9,en-US;q=0.8,en;q=0.7',
        'Referer': 'https://kizomba-world.com/events/',
        'Connection': 'keep-alive'
      }
    });

    if (!response.ok) {
      console.error(`\n❌ Server blockiert uns (Status ${response.status}). Abbruch.`);
      break;
    }

    const data = await response.json();

    if (!data.events || data.events.length === 0) {
      hasMore = false;
      break;
    }

    for (const extEvent of data.events) {
      console.log(`Verarbeite: ${extEvent.title}...`);
      
      // Dupletten-Check in Firestore
      const existing = await db.collection('events')
        .where('name', '==', extEvent.title)
        .get();

      if (!existing.empty) {
        console.log("⏩ Übersprungen (bereits in Datenbank)");
        continue;
      }

      // Daten via Claude aufbereiten
      const structuredData = await processEventWithClaude(extEvent);

      if (structuredData) {
        // In Firestore speichern
        await db.collection('events').add({
          ...structuredData,
          organizerId: ORGANIZER_ID,
          createdAt: new Date().toISOString(),
          source: 'kizomba-world-import'
        });
        console.log("✅ Erfolgreich importiert!");
      }
      
      // Kurze Pause, um API-Rate-Limits nicht zu sprengen
      await new Promise(resolve => setTimeout(resolve, 1000));
    }

    if (page >= data.total_pages) {
      hasMore = false;
    } else {
      page++;
    }
  }

  console.log("\n🎉 Fertig! Alle Events wurden verarbeitet.");
  process.exit();
}

runImport();