// firebase.js
import { initializeApp } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js";
import { getAuth, GoogleAuthProvider } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js";

const firebaseConfig = {
  apiKey: "AIzaSyBfZk13FM9eVVW4xbtkV8ZrrmX6zOcudl8",
  authDomain: "web-design-project-94463.firebaseapp.com",
  projectId: "web-design-project-94463",          // confirm in your console
  storageBucket: "web-design-project-94463.firebasestorage.app",
  messagingSenderId: "510778999659",
  appId: "1:510778999659:web:00d8e0a312f2ed6871822e",
  measurementId: "G-GL92CLLL8K"                                // optional
};

// True once a real API key has been pasted in above.
export const isConfigured = !firebaseConfig.apiKey.startsWith("YOUR_");

// Only start Firebase when configured, so the site still works (with the
// old local-only login) while you are setting things up.
const app = isConfigured ? initializeApp(firebaseConfig) : null;

// Firebase Auth instance (null when not configured).
export const auth = app ? getAuth(app) : null;

// Provider used by the "Continue with Google" button.
export const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({ prompt: "select_account" });

