// 1. Group your Firebase imports together at the very top
import { auth } from "./firebase.js";
import { 
  createUserWithEmailAndPassword, 
  signInWithEmailAndPassword 
} from "firebase/auth";

// 2. The Sign-Up Function
const handleSignUp = async (email, password) => {
  try {
    const userCredential = await createUserWithEmailAndPassword(auth, email, password);
    console.log("User registered successfully:", userCredential.user.uid);
    alert("Account created!");
  } catch (error) {
    console.error("Sign-up error:", error.code);
    alert(error.message);
  }
};

// 3. The Login Function
const handleLogin = async (email, password) => {
  try {
    const userCredential = await signInWithEmailAndPassword(auth, email, password);
    console.log("User logged in:", userCredential.user.uid);
    alert("Logged in successfully!");
  } catch (error) {
    console.error("Login error:", error.code);
    alert(error.message);
  }
};

// 4. Connecting them up to the HTML elements
// Note: Make sure these IDs match the 'id' attributes on your HTML inputs and buttons!

// Event listener for Sign-Up Button
document.getElementById("signup-button")?.addEventListener("click", () => {
  const email = document.getElementById("signup-email").value;
  const password = document.getElementById("signup-password").value;
  handleSignUp(email, password);
});

// Event listener for Login Button
document.getElementById("login-button")?.addEventListener("click", () => {
  const email = document.getElementById("login-email").value;
  const password = document.getElementById("login-password").value;
  handleLogin(email, password);
});
