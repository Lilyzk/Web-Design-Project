// firebase.js
import { initializeApp } from "firebase/app";
import { getAuth } from "firebase/auth";

const firebaseConfig = {
  apiKey: "AIzaSyBfZk13FM9eVVW4xbtkV8ZrrmX6zOcudl8",
  authDomain: "web-design-project-94463.firebaseapp.com",
  projectId: "web-design-project-94463",
  storageBucket: "web-design-project-94463.firebasestorage.app",
  messagingSenderId: "510778999659",
  appId: "1:510778999659:web:00d8e0a312f2ed6871822e",
  measurementId: "G-GL92CLLL8K"
}; 

// Initialize Firebase
const app = initializeApp(firebaseConfig);

// Initialize Firebase Auth and export it
export const auth = getAuth(app);
