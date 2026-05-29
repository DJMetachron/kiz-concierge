require('dotenv').config();
const admin = require('firebase-admin');
const serviceAccount = require('./serviceAccountKey.json'); // Dein gleicher Key wie vorher

// Firebase initialisieren
admin.initializeApp({
  credential: admin.credential.cert(serviceAccount)
});

const db = admin.firestore();

async function cleanupDuplicates() {
  console.log("🧹 Starte Datenbank-Staubsauger...");

  try {
    const eventsSnapshot = await db.collection('events').get();
    console.log(`📦 Insgesamt ${eventsSnapshot.size} Events in der Datenbank gefunden.`);

    // Hier speichern wir die Namen, die wir schon gesehen haben
    const seenNames = new Map(); 
    let deletedCount = 0;
    
    // Firestore erlaubt maximal 500 Operationen pro Batch
    let batch = db.batch();
    let batchCount = 0;
    let totalBatchesProcessed = 0;

    eventsSnapshot.forEach((doc) => {
      const eventData = doc.data();
      
      // Wir bereinigen den Namen für den Vergleich (Kleinbuchstaben, keine Leerzeichen am Rand)
      const rawName = eventData.name || 'Unbenanntes Event';
      const cleanName = rawName.trim().toLowerCase();

      if (seenNames.has(cleanName)) {
        // NAME EXISTIERT BEREITS -> Duplikat löschen
        console.log(`🗑️ Lösche Duplikat: ${rawName}`);
        batch.delete(doc.ref);
        deletedCount++;
        batchCount++;

        // Batch abschicken, wenn das Limit von 500 erreicht ist
        if (batchCount === 500) {
          batch.commit();
          totalBatchesProcessed++;
          console.log(`🚀 Batch ${totalBatchesProcessed} gesendet...`);
          batch = db.batch(); // Neuen Batch starten
          batchCount = 0;
        }
      } else {
        // NEUER NAME -> In die Liste aufnehmen und behalten
        seenNames.set(cleanName, doc.id);
      }
    });

    // Die restlichen Lösch-Befehle abschicken
    if (batchCount > 0) {
      await batch.commit();
      console.log("🚀 Letzten Batch gesendet...");
    }

    console.log("\n=======================================");
    console.log(`✨ FERTIG! Die Datenbank ist wieder sauber.`);
    console.log(`🔥 Es wurden ${deletedCount} Duplikate gelöscht.`);
    console.log(`📅 Es verbleiben ${eventsSnapshot.size - deletedCount} einzigartige Events.`);
    console.log("=======================================\n");

  } catch (error) {
    console.error("❌ Fehler beim Aufräumen:", error);
  } finally {
    process.exit();
  }
}

cleanupDuplicates();