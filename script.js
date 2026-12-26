import { initializeApp } from 'https://www.gstatic.com/firebasejs/12.0.0/firebase-app.js';
import { getAuth, signInWithEmailAndPassword, onAuthStateChanged } from 'https://www.gstatic.com/firebasejs/12.0.0/firebase-auth.js';
import { getFirestore, collection, doc, setDoc, deleteDoc, onSnapshot, query, orderBy } from 'https://www.gstatic.com/firebasejs/12.0.0/firebase-firestore.js';

const firebaseConfig = {
  apiKey: 'AIzaSyCxmY4IszdBO8lzkPVsMFiij4Zk1LREJKc',
  authDomain: 'kimtian-memoirs.firebaseapp.com',
  projectId: 'kimtian-memoirs',
  appId: '1:702291058752:web:b05aaafc0aa4b835057fa5',
};

const app = initializeApp(firebaseConfig);
const ready = firebaseConfig.apiKey !== 'PASTE_HERE';
const auth = ready ? getAuth(app) : null;
const db = ready ? getFirestore(app) : null;

const $ = (selector) => document.querySelector(selector);
const memoryDialog = $('#memoryDialog');
const memoryForm = memoryDialog.querySelector('form');

let memories = [];
let editing = null;
let viewing = null;
const viewDialog = $('#viewDialog');
const since = '2024-12-26';
let letters = [];
let writer = '';
let editingLetter = null;

function chapterNumber(date) {
  if (date < since) return 1;
  const years = date.slice(0, 4) - since.slice(0, 4);
  return date.slice(5) < since.slice(5) ? years : years + 1;
}

function formatDate(date) {
  return new Date(date + 'T00:00').toLocaleDateString('en-US', { dateStyle: 'long' });
}

function createCard(memory) {
  const card = $('#card').content.firstElementChild.cloneNode(true);
  const image = card.querySelector('img');
  image.hidden = !memory.photo;
  card.querySelector('.blank').hidden = Boolean(memory.photo);
  if (memory.photo) image.src = memory.photo;
  image.alt = memory.title;
  card.querySelector('h3').textContent = memory.title;
  card.querySelector('time').textContent = formatDate(memory.date);
  const note = memory.note || '';
  card.querySelector('p').textContent = note.length > 80 ? note.slice(0, 80).trim() + '...' : note;
  card.onclick = () => openView(memory);
  card.onkeydown = (event) => {
    if (event.key === 'Enter') {
      event.preventDefault();
      openView(memory);
    }
  };
  return card;
}

function openView(memory) {
  viewing = memory;
  const image = viewDialog.querySelector('img');
  image.hidden = !memory.photo;
  if (memory.photo) image.src = memory.photo;
  image.alt = memory.title;
  viewDialog.querySelector('h2').textContent = memory.title;
  viewDialog.querySelector('time').textContent = formatDate(memory.date);
  viewDialog.querySelector('p').textContent = memory.note;
  viewDialog.querySelector('.remove').textContent = 'Delete';
  viewDialog.showModal();
}

viewDialog.querySelector('.change').onclick = () => {
  viewDialog.close();
  openMemory(viewing);
};

viewDialog.querySelector('.remove').onclick = async (event) => {
  if (event.target.textContent === 'Delete') {
    event.target.textContent = 'Confirm delete';
    return;
  }
  try {
    await deleteDoc(doc(db, 'memories', viewing.id));
    viewDialog.close();
  } catch (error) {
    event.target.textContent = 'Could not delete';
  }
};

function render() {
  const groups = new Map([[1, []], [2, []]]);
  for (const memory of memories) {
    const number = chapterNumber(memory.date);
    if (!groups.has(number)) groups.set(number, []);
    groups.get(number).push(memory);
  }

  $('#chapters').replaceChildren();
  for (const [number, list] of [...groups].sort((a, b) => a[0] - b[0])) {
    const section = document.createElement('section');
    section.className = 'chapter';
    const heading = document.createElement('h2');
    heading.textContent = 'Year ' + number;
    const cards = document.createElement('div');
    cards.className = 'cards';
    cards.append(...list.map(createCard));
    if (!list.length) cards.textContent = 'No memories yet.';
    section.append(heading, cards);
    $('#chapters').append(section);
  }

  const today = new Date().toLocaleDateString('en-CA');
  $('#days').textContent = Math.floor((new Date(today) - new Date(since)) / 86400000);
  $('#count').textContent = memories.length;
}

function createLetter(letter) {
  const item = $('#letterItem').content.firstElementChild.cloneNode(true);
  item.querySelector('summary').textContent = '✉ ' + (letter.date ? formatDate(letter.date) : 'First letter');
  item.querySelector('.letter').textContent = letter.text;
  item.querySelector('.change').onclick = () => openLetter(letter.from, letter);

  const remove = item.querySelector('.remove');
  remove.onclick = async () => {
    if (remove.textContent === 'Delete') {
      remove.textContent = 'Confirm delete';
      return;
    }
    try {
      await deleteDoc(doc(db, 'letters', letter.id));
    } catch (error) {
      $('#status').textContent = 'Could not delete it: ' + error.message;
    }
  };
  return item;
}

function renderLetters() {
  for (const name of ['rez', 'kayce']) {
    const list = letters
      .filter((letter) => letter.from === name)
      .sort((a, b) => (b.date || '').localeCompare(a.date || '') || b.id.localeCompare(a.id));
    $('#' + name).replaceChildren(...list.map(createLetter));
    if (!list.length) $('#' + name).textContent = 'No letters yet.';
  }
}

async function shrink(file) {
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, 1200 / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement('canvas');
  canvas.width = bitmap.width * scale;
  canvas.height = bitmap.height * scale;
  canvas.getContext('2d').drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  return canvas.toDataURL('image/jpeg', 0.7);
}

function openMemory(memory) {
  editing = memory;
  memoryForm.reset();
  if (memory) {
    memoryForm.elements.title.value = memory.title;
    memoryForm.elements.date.value = memory.date;
    memoryForm.elements.note.value = memory.note;
  }
  memoryForm.querySelector('.error').textContent = '';
  memoryDialog.showModal();
}

$('#add').onclick = () => openMemory(null);

document.querySelectorAll('.close').forEach((button) => {
  button.onclick = () => button.closest('dialog').close();
});

memoryForm.querySelector('.save').onclick = async (event) => {
  if (!memoryForm.reportValidity()) return;
  const { title, date, note, photo } = memoryForm.elements;
  const id = editing ? editing.id : String(Date.now());
  event.target.disabled = true;
  try {
    const picture = photo.files[0] ? await shrink(photo.files[0]) : editing?.photo || '';
    await setDoc(doc(db, 'memories', id), { title: title.value, date: date.value, note: note.value, photo: picture });
    memoryDialog.close();
  } catch (error) {
    memoryForm.querySelector('.error').textContent = 'Not saved: ' + error.message;
  }
  event.target.disabled = false;
};

const letterDialog = $('#letterDialog');
const letterForm = letterDialog.querySelector('form');

function openLetter(from, letter) {
  writer = from;
  editingLetter = letter;
  letterForm.elements.letter.value = letter ? letter.text : '';
  letterForm.querySelector('.error').textContent = '';
  letterDialog.showModal();
}

document.querySelectorAll('.write').forEach((button) => {
  button.onclick = () => openLetter(button.dataset.writer, null);
});

function playSending() {
  $('#sendingText').textContent = 'Sending letter...';
  $('#sending').showModal();
  setTimeout(() => $('#sendingText').textContent = 'Letter sent ♡', 2200);
  setTimeout(() => $('#sending').close(), 3200);
}

letterForm.querySelector('.save').onclick = async (event) => {
  const text = letterForm.elements.letter.value.trim();
  if (!text) {
    letterForm.querySelector('.error').textContent = 'Write something first.';
    return;
  }
  const id = editingLetter ? editingLetter.id : String(Date.now());
  const date = editingLetter ? editingLetter.date || '' : new Date().toLocaleDateString('en-CA');
  event.target.disabled = true;
  try {
    await setDoc(doc(db, 'letters', id), { from: writer, date, text });
    letterDialog.close();
    if (!editingLetter) playSending();
  } catch (error) {
    letterForm.querySelector('.error').textContent = 'Not saved: ' + error.message;
  }
  event.target.disabled = false;
};

const gate = $('#gate');
const stops = [];

gate.oncancel = (event) => event.preventDefault();
gate.onclose = () => {
  if (!auth.currentUser) gate.showModal();
};

$('#loginForm').onsubmit = async (event) => {
  event.preventDefault();
  try {
    await signInWithEmailAndPassword(auth, 'us@example.com', $('#password').value);
    event.target.reset();
    $('#gateText').textContent = '';
  } catch (error) {
    $('#gateText').textContent = error.code === 'auth/invalid-credential' ? 'Wrong password.' : 'Could not sign in: ' + error.message;
  }
};

function watchAuth() {
  onAuthStateChanged(auth, (user) => {
    stops.splice(0).forEach((stop) => stop());
    if (!user) {
      memories = [];
      letters = [];
      render();
      renderLetters();
      if (!gate.open) gate.showModal();
      return;
    }
    gate.close();

    const showError = () => $('#status').textContent = 'Could not load. Please refresh the page.';

    stops.push(onSnapshot(collection(db, 'letters'), (snapshot) => {
      letters = snapshot.docs.map((item) => ({ id: item.id, from: item.id, ...item.data() }));
      renderLetters();
    }, showError));

    stops.push(onSnapshot(query(collection(db, 'memories'), orderBy('date')), (snapshot) => {
      memories = snapshot.docs.map((item) => ({ id: item.id, ...item.data() }));
      $('#status').textContent = '';
      render();
    }, showError));
  });
}

render();
renderLetters();

if (ready) {
  watchAuth();
} else {
  $('#status').textContent = 'Preview only. Saving is off.';
}