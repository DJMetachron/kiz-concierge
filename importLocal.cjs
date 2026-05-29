require('dotenv').config();
const fs = require('fs');
const admin = require('firebase-admin');
const Anthropic = require('@anthropic-ai/sdk');
const serviceAccount = require('./serviceAccountKey.json');

// --- KONFIGURATION ---
const ORGANIZER_ID = "dl9Ujps08pYYnsxCMm8bslvzK052"; 
const CLAUDE_API_KEY = process.env.VITE_CLAUDE_API_KEY; 
const CLAUDE_MODEL = "claude-sonnet-4-6"; // Trage hier deinen funktionierenden Modell-Namen ein!

if (!CLAUDE_API_KEY) {
  console.error("❌ FEHLER: Kein Claude API-Key in der .env Datei gefunden!");
  process.exit(1);
}

admin.initializeApp({
  credential: admin.credential.cert(serviceAccount)
});

const db = admin.firestore();
const anthropic = new Anthropic({ apiKey: CLAUDE_API_KEY });

async function processEventWithClaude(event) {
  const cleanDescription = event.description ? event.description.replace(/<[^>]*>?/gm, ' ').substring(0, 3000) : "";
  
  const prompt = `Analysiere dieses Kizomba-Event und extrahiere die Daten als JSON.
  WICHTIG: Trenne Stadt (city) und Land (country) sauber. 
  ZUSÄTZLICH: Ermittle die geografischen Koordinaten (lat, lng) der Location.
  SEHR WICHTIG: Verwende AUSSCHLIESSLICH valides JSON. Stelle sicher, dass Anführungszeichen innerhalb von Textwerten korrekt escaped sind (\\").
  
  Format: { "name": "...", "startDate": "YYYY-MM-DD", "endDate": "YYYY-MM-DD", "city": "...", "country": "...", "address": "...", "lat": 0.0, "lng": 0.0, "type": "Festival", "genres": "Kizomba", "bookingLink": "..." }
  
  Text: Title: ${event.title} | Link: ${event.url} | Content: ${cleanDescription}`;

  try {
    const msg = await anthropic.messages.create({
      model: CLAUDE_MODEL, 
      max_tokens: 1000,
      messages: [{ role: "user", content: prompt }]
    });

    const jsonStr = msg.content[0].text.replace(/```json|```/g, "").trim();
    
    // Wir versuchen das JSON zu lesen. Wenn Claude Quatsch geliefert hat, greift der Catch-Block.
    try {
      return JSON.parse(jsonStr);
    } catch (parseError) {
      console.error(`\n⚠️ JSON Parse-Fehler bei '${event.title}'. Event wird übersprungen.`);
      return null; // Gibt null zurück, damit die Schleife einfach das nächste Event nimmt
    }

  } catch (apiError) {
    console.error(`\n❌ Claude API-Fehler bei '${event.title}':`, apiError.message);
    return null; // Auch hier: einfach weiter im Text
  }
}
async function runLocalImport() {
  console.log("🚀 Starte lokalen Bulk-Import für alle Seiten...");
  
  // Wir loopen durch die Dateien events1.json bis events5.json
  for (let fileIndex = 1; fileIndex <= 5; fileIndex++) {
    const fileName = `./events${fileIndex}.json`;
    
    console.log(`\n======================================`);
    console.log(`📂 LESE DATEI: ${fileName}`);
    console.log(`======================================`);

    if (!fs.existsSync(fileName)) {
      console.log(`❌ Datei ${fileName} existiert nicht. Überspringe...`);
      continue;
    }

    let data;
    try {
      const rawData = fs.readFileSync(fileName, 'utf-8');
      data = JSON.parse(rawData);
    } catch (err) {
      console.error(`❌ Fehler beim Lesen der ${fileName}:`, err.message);
      continue;
    }
    
    const events = data.events || [];
    console.log(`📦 Gefunden: ${events.length} Events in ${fileName}.`);

    if (events.length === 0) {
      console.log(`Keine Events in ${fileName} gefunden.`);
      continue;
    }

    for (const extEvent of events) {
      console.log(`\nVerarbeite: ${extEvent.title || 'Ohne Titel'}...`);
      
      try {
        const existing = await db.collection('events')
          .where('name', '==', extEvent.title || '')
          .get();

        if (!existing.empty) {
          console.log("⏩ Übersprungen (bereits in Datenbank)");
          continue;
        }

        const structuredData = await processEventWithClaude(extEvent);

        if (structuredData) {
          await db.collection('events').add({
            ...structuredData,
            organizerId: ORGANIZER_ID,
            createdAt: new Date().toISOString(),
            source: 'kizomba-world-import'
          });
          console.log("✅ Erfolgreich in Firebase importiert!");
        }
        
      } catch (err) {
         console.error(`\n❌ Firebase Fehler bei Event '${extEvent.title}':`, err.message);
      }
      
      // Kurze Pause für Claude, damit wir nicht ins Limit laufen
      await new Promise(resolve => setTimeout(resolve, 1500));
    }
  }

  console.log("\n🎉 Fertig! Alle Dateien wurden verarbeitet.");
  process.exit();
}

runLocalImport();