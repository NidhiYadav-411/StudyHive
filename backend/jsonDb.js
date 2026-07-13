const fs = require('fs');
const path = require('path');

const dbPath = path.join(__dirname, 'db.json');

function initDbFile() {
    if (!fs.existsSync(dbPath)) {
        const initial = {
            Users: [],
            Notes: [],
            QuizScores: [],
            Tutorials: [],
            Queries: [],
            Assignments: []
        };
        fs.writeFileSync(dbPath, JSON.stringify(initial, null, 2), 'utf8');
    }
}

function readDb() {
    initDbFile();
    try {
        const content = fs.readFileSync(dbPath, 'utf8');
        return JSON.parse(content);
    } catch (e) {
        console.error("Failed to read JSON DB, returning empty structure", e);
        return {
            Users: [],
            Notes: [],
            QuizScores: [],
            Tutorials: [],
            Queries: [],
            Assignments: []
        };
    }
}

function writeDb(data) {
    try {
        fs.writeFileSync(dbPath, JSON.stringify(data, null, 2), 'utf8');
    } catch (e) {
        console.error("Failed to write to JSON DB", e);
    }
}

async function query(sql, params = []) {
    const data = readDb();
    
    // Normalize whitespace
    const cleanSql = sql.replace(/\s+/g, ' ').trim();
    
    // 1. CREATE DATABASE or CREATE TABLE or ALTER TABLE or SHOW COLUMNS (Migration Queries)
    if (/^CREATE\s+DATABASE/i.test(cleanSql) || /^CREATE\s+TABLE/i.test(cleanSql)) {
        return [ { affectedRows: 0 } ];
    }
    
    if (/^ALTER\s+TABLE/i.test(cleanSql) || /^SHOW\s+COLUMNS/i.test(cleanSql)) {
        return [ [] ];
    }
    
    // 2. Users Table Queries
    // SELECT * FROM Users WHERE role = ?
    if (/SELECT\s+\*\s+FROM\s+Users\s+WHERE\s+role\s*=\s*\?/i.test(cleanSql)) {
        const role = params[0];
        const rows = data.Users.filter(u => u.role === role);
        return [ rows ];
    }
    
    // SELECT * FROM Users WHERE email = ?
    if (/SELECT\s+\*\s+FROM\s+Users\s+WHERE\s+email\s*=\s*\?/i.test(cleanSql)) {
        const email = params[0];
        const rows = data.Users.filter(u => u.email === email);
        return [ rows ];
    }
    
    // SELECT id, name, email, role, points FROM Users WHERE id = ?
    if (/SELECT\s+id,\s*name,\s*email,\s*role,\s*points\s+FROM\s+Users\s+WHERE\s+id\s*=\s*\?/i.test(cleanSql)) {
        const id = parseInt(params[0], 10);
        const rows = data.Users.filter(u => u.id === id).map(u => ({
            id: u.id,
            name: u.name,
            email: u.email,
            role: u.role,
            points: u.points || 0
        }));
        return [ rows ];
    }
    
    // INSERT INTO Users (name, email, password_hash, role) VALUES (?, ?, ?, ?)
    // or INSERT INTO Users (name, email, password_hash) VALUES (?, ?, ?)
    if (/INSERT\s+INTO\s+Users/i.test(cleanSql)) {
        let name, email, password_hash, role;
        if (cleanSql.includes('role')) {
            [name, email, password_hash, role] = params;
        } else {
            [name, email, password_hash] = params;
            role = 'student';
        }
        
        // Ensure email uniqueness
        if (data.Users.some(u => u.email.toLowerCase() === email.toLowerCase())) {
            const err = new Error(`Duplicate entry '${email}' for key 'Users.email'`);
            err.code = 'ER_DUP_ENTRY';
            throw err;
        }
        
        const newId = data.Users.length > 0 ? Math.max(...data.Users.map(u => u.id)) + 1 : 1;
        const newUser = { id: newId, name, email, password_hash, role, points: 0 };
        data.Users.push(newUser);
        writeDb(data);
        return [ { insertId: newId, affectedRows: 1 } ];
    }
    
    // UPDATE Users SET points = points + 10 WHERE id = ?
    if (/UPDATE\s+Users\s+SET\s+points\s*=\s*points\s*\+\s*10\s+WHERE\s+id\s*=\s*\?/i.test(cleanSql)) {
        const id = parseInt(params[0], 10);
        let updated = false;
        data.Users = data.Users.map(u => {
            if (u.id === id) {
                u.points = (u.points || 0) + 10;
                updated = true;
            }
            return u;
        });
        if (updated) writeDb(data);
        return [ { affectedRows: updated ? 1 : 0 } ];
    }
    
    // 3. Notes Table Queries
    // SELECT * FROM Notes WHERE status = 'approved' ORDER BY uploaded_at DESC
    if (/SELECT\s+\*\s+FROM\s+Notes\s+WHERE\s+status\s*=\s*'approved'\s+ORDER\s+BY\s+uploaded_at\s+DESC/i.test(cleanSql)) {
        const rows = data.Notes.filter(n => n.status === 'approved')
            .sort((a, b) => new Date(b.uploaded_at || 0) - new Date(a.uploaded_at || 0));
        return [ rows ];
    }

    // SELECT * FROM Notes WHERE status = 'approved' (context RAG fetching)
    if (/SELECT\s+\*\s+FROM\s+Notes\s+WHERE\s+status\s*=\s*'approved'/i.test(cleanSql)) {
        const rows = data.Notes.filter(n => n.status === 'approved');
        return [ rows ];
    }
    
    // SELECT * FROM Notes WHERE status = 'pending' ORDER BY uploaded_at DESC
    if (/SELECT\s+\*\s+FROM\s+Notes\s+WHERE\s+status\s*=\s*'pending'\s+ORDER\s+BY\s+uploaded_at\s+DESC/i.test(cleanSql)) {
        const rows = data.Notes.filter(n => n.status === 'pending')
            .sort((a, b) => new Date(b.uploaded_at || 0) - new Date(a.uploaded_at || 0));
        return [ rows ];
    }
    
    // SELECT * FROM Notes WHERE id = ?
    if (/SELECT\s+\*\s+FROM\s+Notes\s+WHERE\s+id\s*=\s*\?/i.test(cleanSql)) {
        const id = parseInt(params[0], 10);
        const rows = data.Notes.filter(n => n.id === id);
        return [ rows ];
    }
    
    // INSERT INTO Notes (subject, topic, original_name, filename, filepath, uploaded_by, status) VALUES (?, ?, ?, ?, ?, ?, ?)
    if (/INSERT\s+INTO\s+Notes/i.test(cleanSql)) {
        const [subject, topic, original_name, filename, filepath, uploaded_by, status] = params;
        const newId = data.Notes.length > 0 ? Math.max(...data.Notes.map(n => n.id)) + 1 : 1;
        const newNote = {
            id: newId,
            subject,
            topic,
            original_name,
            filename,
            filepath,
            uploaded_by: uploaded_by ? parseInt(uploaded_by, 10) : null,
            status: status || 'approved',
            uploaded_at: new Date().toISOString()
        };
        data.Notes.push(newNote);
        writeDb(data);
        return [ { insertId: newId, affectedRows: 1 } ];
    }
    
    // UPDATE Notes SET status = ? WHERE id = ?
    if (/UPDATE\s+Notes\s+SET\s+status\s*=\s*['"]?(\w+)['"]?\s+WHERE\s+id\s*=\s*\?/i.test(cleanSql)) {
        const match = cleanSql.match(/UPDATE\s+Notes\s+SET\s+status\s*=\s*['"]?(\w+)['"]?\s+WHERE\s+id\s*=\s*\?/i);
        const status = match[1];
        const id = parseInt(params[0], 10);
        let updated = false;
        data.Notes = data.Notes.map(n => {
            if (n.id === id) {
                n.status = status;
                updated = true;
            }
            return n;
        });
        if (updated) writeDb(data);
        return [ { affectedRows: updated ? 1 : 0 } ];
    }
    
    // SELECT uploaded_by FROM Notes WHERE id = ?
    if (/SELECT\s+uploaded_by\s+FROM\s+Notes\s+WHERE\s+id\s*=\s*\?/i.test(cleanSql)) {
        const id = parseInt(params[0], 10);
        const rows = data.Notes.filter(n => n.id === id).map(n => ({ uploaded_by: n.uploaded_by }));
        return [ rows ];
    }
    
    // 4. QuizScores Table Queries
    // INSERT INTO QuizScores (user_id, quiz_id, score, total) VALUES (?, ?, ?, ?)
    if (/INSERT\s+INTO\s+QuizScores/i.test(cleanSql)) {
        const [user_id, quiz_id, score, total] = params;
        const newId = data.QuizScores.length > 0 ? Math.max(...data.QuizScores.map(q => q.id)) + 1 : 1;
        const newScore = {
            id: newId,
            user_id: parseInt(user_id, 10),
            quiz_id,
            score: parseInt(score, 10),
            total: parseInt(total, 10),
            taken_at: new Date().toISOString()
        };
        data.QuizScores.push(newScore);
        writeDb(data);
        return [ { insertId: newId, affectedRows: 1 } ];
    }
    
    // SELECT * FROM QuizScores WHERE user_id = ? ORDER BY taken_at ASC
    if (/SELECT\s+\*\s+FROM\s+QuizScores\s+WHERE\s+user_id\s*=\s*\?/i.test(cleanSql)) {
        const user_id = parseInt(params[0], 10);
        const rows = data.QuizScores.filter(q => q.user_id === user_id)
            .sort((a, b) => new Date(a.taken_at || 0) - new Date(b.taken_at || 0));
        return [ rows ];
    }
    
    // 5. Tutorials Table Queries
    // SELECT * FROM Tutorials ORDER BY uploaded_at DESC or SELECT * FROM Tutorials
    if (/SELECT\s+\*\s+FROM\s+Tutorials/i.test(cleanSql)) {
        const rows = data.Tutorials.sort((a, b) => new Date(b.uploaded_at || 0) - new Date(a.uploaded_at || 0));
        return [ rows ];
    }
    
    // INSERT INTO Tutorials (title, video_url) VALUES (?, ?)
    if (/INSERT\s+INTO\s+Tutorials/i.test(cleanSql)) {
        const [title, video_url] = params;
        const newId = data.Tutorials.length > 0 ? Math.max(...data.Tutorials.map(t => t.id)) + 1 : 1;
        const newTutorial = {
            id: newId,
            title,
            video_url,
            uploaded_at: new Date().toISOString()
        };
        data.Tutorials.push(newTutorial);
        writeDb(data);
        return [ { insertId: newId, affectedRows: 1 } ];
    }
    
    // DELETE FROM Tutorials WHERE id = ?
    if (/DELETE\s+FROM\s+Tutorials\s+WHERE\s+id\s*=\s*\?/i.test(cleanSql)) {
        const id = parseInt(params[0], 10);
        const lenBefore = data.Tutorials.length;
        data.Tutorials = data.Tutorials.filter(t => t.id !== id);
        const updated = lenBefore !== data.Tutorials.length;
        if (updated) writeDb(data);
        return [ { affectedRows: updated ? 1 : 0 } ];
    }
    
    // 6. Queries (AI Assist) Table Queries
    // SELECT * FROM Queries ORDER BY created_at DESC
    if (/SELECT\s+\*\s+FROM\s+Queries/i.test(cleanSql)) {
        const rows = data.Queries.sort((a, b) => new Date(b.created_at || 0) - new Date(a.created_at || 0));
        return [ rows ];
    }
    
    // INSERT INTO Queries (student_name, question, ai_answer) VALUES (?, ?, ?)
    if (/INSERT\s+INTO\s+Queries/i.test(cleanSql)) {
        const [student_name, question, ai_answer] = params;
        const newId = data.Queries.length > 0 ? Math.max(...data.Queries.map(q => q.id)) + 1 : 1;
        const newQuery = {
            id: newId,
            student_name,
            question,
            ai_answer,
            created_at: new Date().toISOString()
        };
        data.Queries.push(newQuery);
        writeDb(data);
        return [ { insertId: newId, affectedRows: 1 } ];
    }
    
    // 7. Assignments Table Queries
    // SELECT * FROM Assignments WHERE status = 'approved' ORDER BY uploaded_at DESC
    if (/SELECT\s+\*\s+FROM\s+Assignments\s+WHERE\s+status\s*=\s*'approved'\s+ORDER\s+BY\s+uploaded_at\s+DESC/i.test(cleanSql)) {
        const rows = data.Assignments.filter(a => a.status === 'approved')
            .sort((a, b) => new Date(b.uploaded_at || 0) - new Date(a.uploaded_at || 0));
        return [ rows ];
    }
    
    // SELECT * FROM Assignments WHERE status = 'pending' ORDER BY uploaded_at DESC
    if (/SELECT\s+\*\s+FROM\s+Assignments\s+WHERE\s+status\s*=\s*'pending'\s+ORDER\s+BY\s+uploaded_at\s+DESC/i.test(cleanSql)) {
        const rows = data.Assignments.filter(a => a.status === 'pending')
            .sort((a, b) => new Date(b.uploaded_at || 0) - new Date(a.uploaded_at || 0));
        return [ rows ];
    }
    
    // SELECT * FROM Assignments ORDER BY uploaded_at DESC or SELECT * FROM Assignments
    if (/SELECT\s+\*\s+FROM\s+Assignments/i.test(cleanSql)) {
        const rows = data.Assignments.sort((a, b) => new Date(b.uploaded_at || 0) - new Date(a.uploaded_at || 0));
        return [ rows ];
    }
    
    // INSERT INTO Assignments (title, filename, filepath, uploaded_by, status) VALUES (?, ?, ?, ?, ?)
    // OR INSERT INTO Assignments (title, filename, filepath) VALUES (?, ?, ?)
    if (/INSERT\s+INTO\s+Assignments/i.test(cleanSql)) {
        const newId = data.Assignments.length > 0 ? Math.max(...data.Assignments.map(a => a.id)) + 1 : 1;
        let newAssignment;
        if (params.length >= 5) {
            const [title, filename, filepath, uploaded_by, status] = params;
            newAssignment = {
                id: newId,
                title,
                filename,
                filepath,
                uploaded_by: uploaded_by ? parseInt(uploaded_by, 10) : null,
                status: status || 'approved',
                uploaded_at: new Date().toISOString()
            };
        } else {
            const [title, filename, filepath] = params;
            newAssignment = {
                id: newId,
                title,
                filename,
                filepath,
                uploaded_by: null,
                status: 'approved',
                uploaded_at: new Date().toISOString()
            };
        }
        data.Assignments.push(newAssignment);
        writeDb(data);
        return [ { insertId: newId, affectedRows: 1 } ];
    }
    
    // DELETE FROM Assignments WHERE id = ?
    if (/DELETE\s+FROM\s+Assignments\s+WHERE\s+id\s*=\s*\?/i.test(cleanSql)) {
        const id = parseInt(params[0], 10);
        const lenBefore = data.Assignments.length;
        data.Assignments = data.Assignments.filter(a => a.id !== id);
        const updated = lenBefore !== data.Assignments.length;
        if (updated) writeDb(data);
        return [ { affectedRows: updated ? 1 : 0 } ];
    }
    
    // UPDATE Assignments SET status = ? WHERE id = ?
    if (/UPDATE\s+Assignments\s+SET\s+status\s*=\s*['"]?(\w+)['"]?\s+WHERE\s+id\s*=\s*\?/i.test(cleanSql)) {
        const match = cleanSql.match(/UPDATE\s+Assignments\s+SET\s+status\s*=\s*['"]?(\w+)['"]?\s+WHERE\s+id\s*=\s*\?/i);
        const status = match[1];
        const id = parseInt(params[0], 10);
        let updated = false;
        data.Assignments = data.Assignments.map(a => {
            if (a.id === id) {
                a.status = status;
                updated = true;
            }
            return a;
        });
        if (updated) writeDb(data);
        return [ { affectedRows: updated ? 1 : 0 } ];
    }
    
    // SELECT uploaded_by FROM Assignments WHERE id = ?
    if (/SELECT\s+uploaded_by\s+FROM\s+Assignments\s+WHERE\s+id\s*=\s*\?/i.test(cleanSql)) {
        const id = parseInt(params[0], 10);
        const rows = data.Assignments.filter(a => a.id === id).map(a => ({ uploaded_by: a.uploaded_by }));
        return [ rows ];
    }
    
    // 8. General Health Check SELECT 1
    if (cleanSql === 'SELECT 1') {
        return [ [ { 1: 1 } ] ];
    }
    
    console.warn("UNMATCHED SQL IN FALLBACK DB:", cleanSql, params);
    return [ [] ];
}

class Connection {
    async beginTransaction() {}
    async commit() {}
    async rollback() {}
    async query(sql, params) {
        return query(sql, params);
    }
    release() {}
}

class Pool {
    async query(sql, params) {
        return query(sql, params);
    }
    async getConnection() {
        return new Connection();
    }
    async end() {}
}

module.exports = {
    createPool: () => new Pool(),
    query
};
