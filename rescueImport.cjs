require('dotenv').config();
const fs = require('fs');
const admin = require('firebase-admin');
const Anthropic = require('@anthropic-ai/sdk');
const serviceAccount = require('./serviceAccountKey.json');

// --- KONFIGURATION ---
const ORGANIZER_ID = "dl9Ujps08pYYnsxCMm8bslvzK052"; 
const CLAUDE_API_KEY = process.env.VITE_CLAUDE_API_KEY; 
const CLAUDE_MODEL = "claude-sonnet-4-6"; // Wieder dein funktionierendes Modell rein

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
  // 1. WORKAROUND: Aggressive Text-Wäsche BEVOR Claude die Daten sieht
  // Wir entfernen alle doppelten Anführungszeichen und ersetzen sie durch einfache
  // Wir killen alle Zeilenumbrüche, da diese JSON oft zerstören
  const safeTitle = (event.title || "").replace(/"/g, "'").replace(/\n/g, ' ');
  let safeDescription = (event.description || "")
      .replace(/<[^>]*>?/gm, ' ') // HTML Tags entfernen
      .replace(/"/g, "'")         // Doppelte Anführungszeichen zu einfachen
      .replace(/\n/g, ' ')        // Zeilenumbrüche zu Leerzeichen
      .substring(0, 3000);

  // 2. WORKAROUND: Kugel-sicherer Prompt
  const prompt = `Analysiere dieses Kizomba-Event und extrahiere die Daten als JSON.
  WICHTIG: Trenne Stadt (city) und Land (country) sauber. 
  Ermittle die geografischen Koordinaten (lat, lng) der Location.
  
  CRITICAL JSON RULES:
  - Verwende KEINE doppelten Anführungszeichen (") innerhalb der Werte. Nutze stattdessen einfache Apostrophe (').
  - Erzeuge keine Zeilenumbrüche (\\n) in den Werten.
  - Formatiere die Ausgabe als striktes, fehlerfreies JSON.
  
  Format: { "name": "...", "startDate": "YYYY-MM-DD", "endDate": "YYYY-MM-DD", "city": "...", "country": "...", "address": "...", "lat": 0.0, "lng": 0.0, "type": "Festival", "genres": "Kizomba", "bookingLink": "..." }
  
  Text: Title: ${safeTitle} | Link: ${event.url} | Content: ${safeDescription}`;

  try {
    const msg = await anthropic.messages.create({
      model: CLAUDE_MODEL, 
      max_tokens: 1000,
      messages: [{ role: "user", content: prompt }]
    });

    // Schneidet brutal alles weg, was nicht innerhalb der JSON-Klammern { } steht
    const jsonStr = msg.content[0].text.match(/\{[\s\S]*\}/)[0];
    
    try {
      return JSON.parse(jsonStr);
    } catch (parseError) {
      console.error(`\n⚠️ IMMER NOCH FEHLER bei '${safeTitle}':`, parseError.message);
      // Wenn es jetzt noch knallt, loggen wir den Claude-String, um den Übeltäter zu sehen
      console.log("Claude Output war:", jsonStr);
      return null; 
    }

  } catch (apiError) {
    console.error(`\n❌ Claude API-Fehler bei '${safeTitle}':`, apiError.message);
    return null; 
  }
}

async function runRescueImport() {
  console.log("🚑 Starte Rescue-Import für fehlgeschlagene Events...");
  
  for (let fileIndex = 1; fileIndex <= 5; fileIndex++) {
    const fileName = `./events${fileIndex}.json`;
    
    if (!fs.existsSync(fileName)) continue;

    let data;
    try {
      const rawData = fs.readFileSync(fileName, 'utf-8');
      data = JSON.parse(rawData);
    } catch (err) {
      continue;
    }
    
    const events = data.events || [];

    for (const extEvent of events) {
      try {
        const existing = await db.collection('events')
          .where('name', '==', extEvent.title || '')
          .get();

        if (!existing.empty) {
          // Wir geben hier keinen Log mehr aus, sonst wird das Terminal überschwemmt. 
          // Er springt einfach lautlos drüber!
          continue;
        }

        console.log(`\nVersuche Rettung: ${extEvent.title || 'Ohne Titel'}...`);
        const structuredData = await processEventWithClaude(extEvent);

        if (structuredData) {
          await db.collection('events').add({
            ...structuredData,
            organizerId: ORGANIZER_ID,
            createdAt: new Date().toISOString(),
            source: 'kizomba-world-rescue'
          });
          console.log("✅ RETTUNG ERFOLGREICH in Firebase importiert!");
        }
        
      } catch (err) {
         console.error(`\n❌ Firebase Fehler bei Event '${extEvent.title}':`, err.message);
      }
      
      await new Promise(resolve => setTimeout(resolve, 1500));
    }
  }

  console.log("\n🎉 Rescue-Run beendet!");
  process.exit();
}

runRescueImport();