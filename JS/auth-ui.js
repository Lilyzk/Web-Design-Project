// 1. Group your Firebase imports together at the very top
import { auth, googleProvider, isConfigured } from "./firebase.js";
import {
  createUserWithEmailAndPassword,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
  updateProfile,
  onAuthStateChanged,
  getAdditionalUserInfo
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js";

/* While a sign-in the user started is in progress we call script.js
   ourselves (with the right "new account" info), so the session listener
   below stays quiet to avoid a double call. */
let interactive = false;

/* Turn Firebase error codes into messages a student can understand. */
function friendly(e) {
  const map = {
    "auth/invalid-email": "That email address doesn’t look right.",
    "auth/missing-password": "Enter your password.",
    "auth/weak-password": "Use a password with at least 6 characters.",
    "auth/email-already-in-use": "An account with that email already exists. Try logging in.",
    "auth/invalid-credential": "Wrong email or password.",
    "auth/user-not-found": "No account found with that email.",
    "auth/wrong-password": "Wrong email or password.",
    "auth/too-many-requests": "Too many attempts. Wait a moment and try again.",
    "auth/network-request-failed": "Network problem. Check your connection.",
    "auth/popup-blocked": "Your browser blocked the Google pop-up. Allow pop-ups and try again.",
    "auth/unauthorized-domain": "This domain isn’t authorized in Firebase. Add it under Authentication > Settings > Authorized domains.",
    "auth/operation-not-allowed": "This sign-in method isn’t enabled in the Firebase console yet."
  };
  return map[e && e.code] || "Something went wrong. Please try again.";
}

/* Wrap an interactive sign-in so the listener stays quiet while it runs. */
async function run(fn) {
  interactive = true;
  try {
    return await fn();
  } finally {
    interactive = false;
  }
}

const azAuth = {
  configured: isConfigured,
  friendly,

  /* Create an account with email + password. */
  signUp: (email, password, name) => run(async () => {
    const cred = await createUserWithEmailAndPassword(auth, email, password);
    if (name) await updateProfile(cred.user, { displayName: name });
    // isNew = true so script.js can start the free-credit allowance.
    window.onFirebaseUser(auth.currentUser, { fresh: true, isNew: true });
  }),

  /* Log in with email + password. */
  logIn: (email, password) => run(async () => {
    const cred = await signInWithEmailAndPassword(auth, email, password);
    window.onFirebaseUser(cred.user, { fresh: true, isNew: false });
  }),

  /* "Continue with Google": works for both new and returning users. */
  google: () => run(async () => {
    try {
      const cred = await signInWithPopup(auth, googleProvider);
      const info = getAdditionalUserInfo(cred);
      window.onFirebaseUser(cred.user, { fresh: true, isNew: !!(info && info.isNewUser) });
    } catch (e) {
      // Closing the pop-up is not an error worth showing.
      if (e.code === "auth/popup-closed-by-user" || e.code === "auth/cancelled-popup-request") return;
      throw e;
    }
  }),

  /* Sign out of Firebase. */
  logOut: () => signOut(auth)
};

if (!isConfigured) {
  // No Firebase keys yet: tell script.js to keep using the local login.
  console.warn("Firebase isn’t configured yet (see firebase.js). Using local login.");
  if (typeof window.onAuthUnavailable === "function") window.onAuthUnavailable();
} else {
  window.azAuth = azAuth;

  /* Restore the session when the page loads or is refreshed. */
  onAuthStateChanged(auth, fbUser => {
    if (interactive) return;                 // sign-in handled above
    if (fbUser) window.onFirebaseUser(fbUser, { fresh: false, isNew: false });
  });
}
