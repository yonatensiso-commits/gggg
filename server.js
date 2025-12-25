// server.js
const express = require('express');
const cors = require('cors');
const fs = require('fs').promises;
const path = require('path');
const crypto = require('crypto');

const app = express();
const PORT = process.env.PORT || 3000;
const DB_PATH = path.join(__dirname, 'db.json');

app.use(cors());
app.use(express.json());

// --- קריאה וכתיבה ל-db.json ---

async function loadDb() {
    try {
        const data = await fs.readFile(DB_PATH, 'utf8');
        return JSON.parse(data);
    } catch (err) {
        if (err.code === 'ENOENT') {
            const initial = { users: [] };
            await fs.writeFile(DB_PATH, JSON.stringify(initial, null, 2));
            return initial;
        }
        throw err;
    }
}

async function saveDb(db) {
    await fs.writeFile(DB_PATH, JSON.stringify(db, null, 2));
}

// --- "סשנים" בזיכרון: token -> username ---

const sessions = {};

function createToken() {
    return crypto.randomBytes(24).toString('hex');
}

async function authMiddleware(req, res, next) {
    const authHeader = req.headers['authorization'] || '';
    const [type, token] = authHeader.split(' ');

    if (type !== 'Bearer' || !token || !sessions[token]) {
        return res.status(401).json({ error: 'לא מחובר' });
    }

    req.username = sessions[token];
    req.token = token;
    next();
}

// --- התחברות / יצירת משתמש ---
// POST /api/auth  body: { username, password }
app.post('/api/auth', async (req, res) => {
    const { username, password } = req.body || {};

    if (!username || !password) {
        return res.status(400).json({ error: 'חייבים שם משתמש וסיסמה' });
    }

    const db = await loadDb();
    let user = db.users.find(u => u.username === username);

    if (!user) {
        user = {
            username,
            password,     // ללימוד – שומרים כטקסט רגיל
            movies: []
        };
        db.users.push(user);
        await saveDb(db);
    } else {
        if (user.password !== password) {
            return res.status(401).json({ error: 'סיסמה שגויה' });
        }
    }

    const token = createToken();
    sessions[token] = username;

    res.json({ username, token });
});

// --- קבלת כל הסרטים של המשתמש ---
// GET /api/movies
app.get('/api/movies', authMiddleware, async (req, res) => {
    const db = await loadDb();
    const user = db.users.find(u => u.username === req.username);

    if (!user) {
        return res.status(404).json({ error: 'המשתמש לא נמצא' });
    }

    res.json({ movies: user.movies || [] });
});

// --- הוספת סרט חדש ---
// POST /api/movies
app.post('/api/movies', authMiddleware, async (req, res) => {
    const { title, year, rating, comment, genre } = req.body || {};

    if (!title) {
        return res.status(400).json({ error: 'חייבים שם סרט' });
    }

    const db = await loadDb();
    const user = db.users.find(u => u.username === req.username);

    if (!user) {
        return res.status(404).json({ error: 'המשתמש לא נמצא' });
    }

    const movie = {
        id: Date.now(),
        title: String(title),
        year: year ? String(year) : '',
        rating: typeof rating === 'number' ? rating : Number(rating) || 0,
        comment: comment ? String(comment) : '',
        genre: genre ? String(genre) : ''
    };

    user.movies.push(movie);
    await saveDb(db);

    res.status(201).json(movie);
});

// --- עדכון סרט קיים ---
// PUT /api/movies/:id
app.put('/api/movies/:id', authMiddleware, async (req, res) => {
    const movieId = Number(req.params.id);
    const { title, year, rating, comment, genre } = req.body || {};

    if (!title) {
        return res.status(400).json({ error: 'חייבים שם סרט' });
    }

    const db = await loadDb();
    const user = db.users.find(u => u.username === req.username);

    if (!user) {
        return res.status(404).json({ error: 'המשתמש לא נמצא' });
    }

    const movieIndex = user.movies.findIndex(m => m.id === movieId);
    if (movieIndex === -1) {
        return res.status(404).json({ error: 'הסרט לא נמצא' });
    }

    const updatedMovie = {
        ...user.movies[movieIndex],
        title: String(title),
        year: year ? String(year) : '',
        rating: typeof rating === 'number' ? rating : Number(rating) || 0,
        comment: comment ? String(comment) : '',
        genre: genre ? String(genre) : ''
    };

    user.movies[movieIndex] = updatedMovie;
    await saveDb(db);

    res.json(updatedMovie);
});

// --- מחיקת סרט ---
// DELETE /api/movies/:id
app.delete('/api/movies/:id', authMiddleware, async (req, res) => {
    const movieId = Number(req.params.id);

    const db = await loadDb();
    const user = db.users.find(u => u.username === req.username);

    if (!user) {
        return res.status(404).json({ error: 'המשתמש לא נמצא' });
    }

    const originalLen = user.movies.length;
    user.movies = user.movies.filter(m => m.id !== movieId);

    if (user.movies.length === originalLen) {
        return res.status(404).json({ error: 'הסרט לא נמצא' });
    }

    await saveDb(db);
    res.status(204).end();
});

// --- הפעלת השרת ---
app.listen(PORT, () => {
    console.log(`✅ Server listening on http://localhost:${PORT}`);
});