const express = require('express');
const session = require('express-session');
const bcrypt = require('bcrypt');
const fs = require('fs');
const path = require('path');

const app = express();
const PORT = process.env.PORT || 3000;

// CONFIGURATION
const ADMIN_USERNAME = 'admin';
const ADMIN_PASSWORD = 'changeme123'; // CHANGE THIS ON FIRST LOGIN
const SECRET_KEY = process.env.SECRET_KEY || 'your-super-secret-key-change-this';

// Data file where scripts are stored
const DATA_FILE = path.join(__dirname, 'scripts.json');

// Initialize scripts data if not exists
if (!fs.existsSync(DATA_FILE)) {
    fs.writeFileSync(DATA_FILE, JSON.stringify({
        scripts: [
            {
                id: "example",
                name: "Example Script",
                description: "A sample script to get you started",
                code: 'print("Hello from your first script!")\n-- Add your code here',
                enabled: true,
                created: new Date().toISOString()
            }
        ]
    }, null, 2));
}

function loadScripts() {
    const data = fs.readFileSync(DATA_FILE, 'utf8');
    return JSON.parse(data);
}

function saveScripts(data) {
    fs.writeFileSync(DATA_FILE, JSON.stringify(data, null, 2));
}

// Middleware
app.use(express.json());
app.use(express.urlencoded({ extended: true }));
app.use(express.static('public'));
app.use(session({
    secret: SECRET_KEY,
    resave: false,
    saveUninitialized: false,
    cookie: { secure: false } // set to true if using HTTPS
}));

// Auth check function
function isAuthenticated(req, res, next) {
    if (req.session.authenticated) return next();
    res.status(401).json({ error: 'Unauthorized' });
}

// ========== API ROUTES FOR ADMIN PANEL ==========

// Login endpoint
app.post('/api/login', async (req, res) => {
    const { username, password } = req.body;
    if (username === ADMIN_USERNAME && password === ADMIN_PASSWORD) {
        req.session.authenticated = true;
        res.json({ success: true });
    } else {
        res.status(401).json({ error: 'Invalid credentials' });
    }
});

// Check if logged in
app.get('/api/check-auth', (req, res) => {
    res.json({ authenticated: !!req.session.authenticated });
});

// Logout
app.post('/api/logout', (req, res) => {
    req.session.destroy();
    res.json({ success: true });
});

// Get all scripts
app.get('/api/scripts', isAuthenticated, (req, res) => {
    const data = loadScripts();
    res.json(data.scripts);
});

// Get single script
app.get('/api/scripts/:id', isAuthenticated, (req, res) => {
    const data = loadScripts();
    const script = data.scripts.find(s => s.id === req.params.id);
    if (!script) return res.status(404).json({ error: 'Script not found' });
    res.json(script);
});

// Create new script
app.post('/api/scripts', isAuthenticated, (req, res) => {
    const { id, name, description, code, enabled } = req.body;
    if (!id || !name) return res.status(400).json({ error: 'ID and name required' });
    
    const data = loadScripts();
    if (data.scripts.find(s => s.id === id)) {
        return res.status(400).json({ error: 'Script ID already exists' });
    }
    
    const newScript = {
        id: id.toLowerCase().replace(/[^a-z0-9-_]/g, ''),
        name,
        description: description || '',
        code: code || '',
        enabled: enabled !== undefined ? enabled : true,
        created: new Date().toISOString(),
        updated: new Date().toISOString()
    };
    
    data.scripts.push(newScript);
    saveScripts(data);
    res.json(newScript);
});

// Update script
app.put('/api/scripts/:id', isAuthenticated, (req, res) => {
    const { name, description, code, enabled } = req.body;
    const data = loadScripts();
    const index = data.scripts.findIndex(s => s.id === req.params.id);
    if (index === -1) return res.status(404).json({ error: 'Script not found' });
    
    data.scripts[index] = {
        ...data.scripts[index],
        name: name || data.scripts[index].name,
        description: description !== undefined ? description : data.scripts[index].description,
        code: code !== undefined ? code : data.scripts[index].code,
        enabled: enabled !== undefined ? enabled : data.scripts[index].enabled,
        updated: new Date().toISOString()
    };
    
    saveScripts(data);
    res.json(data.scripts[index]);
});

// Delete script
app.delete('/api/scripts/:id', isAuthenticated, (req, res) => {
    const data = loadScripts();
    const newScripts = data.scripts.filter(s => s.id !== req.params.id);
    if (newScripts.length === data.scripts.length) {
        return res.status(404).json({ error: 'Script not found' });
    }
    data.scripts = newScripts;
    saveScripts(data);
    res.json({ success: true });
});

// ========== ROBLOX ENDPOINT (protected by User-Agent + Secret) ==========
app.get('/raw/:scriptId', (req, res) => {
    const userAgent = req.headers['user-agent'] || '';
    const clientSecret = req.headers['x-game-secret'] || '';
    
    // Block non-Roblox user agents (browsers, curl, etc.)
    if (!userAgent.includes('Roblox')) {
        return res.status(403).send('Access denied: This resource is only available to Roblox.');
    }
    
    // Check secret key
    if (clientSecret !== SECRET_KEY) {
        return res.status(403).send('Access denied: Invalid secret key.');
    }
    
    const scriptId = req.params.scriptId;
    const data = loadScripts();
    const script = data.scripts.find(s => s.id === scriptId);
    
    if (!script) {
        return res.status(404).send('Script not found.');
    }
    
    if (!script.enabled) {
        return res.status(403).send('This script is currently disabled.');
    }
    
    res.type('text/plain');
    res.send(script.code);
});

// Serve admin HTML page
app.get('/admin', (req, res) => {
    res.sendFile(path.join(__dirname, 'public', 'admin.html'));
});

app.listen(PORT, () => {
    console.log(`Server running on http://localhost:${PORT}`);
    console.log(`Admin panel: http://localhost:${PORT}/admin`);
    console.log(`Default login: admin / changeme123`);
});