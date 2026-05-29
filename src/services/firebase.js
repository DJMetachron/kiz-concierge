import { initializeApp } from "firebase/app";
import { getFirestore } from "firebase/firestore";
import { getStorage } from "firebase/storage";
import { getAuth, GoogleAuthProvider } from "firebase/auth"; // <--- NEU

const firebaseConfig = {
  apiKey: "AIzaSyDjO6guqoMdhHAJCm4QuYAkEfKqDN4Ns6U",
  authDomain: "project-med-a1ca5.firebaseapp.com",
  projectId: "project-med-a1ca5",
  storageBucket: "project-med-a1ca5.firebasestorage.app",
  messagingSenderId: "918183142570",
  appId: "1:918183142570:web:07888fa44f8b065bdc5cd3",
  measurementId: "G-K8EMZ8FF2Y"
};

const app = initializeApp(firebaseConfig);

export const db = getFirestore(app);
export const storage = getStorage(app);
export const auth = getAuth(app); // <--- NEU
export const googleProvider = new GoogleAuthProvider(); // <--- NEU
export default app;

