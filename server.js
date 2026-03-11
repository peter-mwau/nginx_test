const express = require('express');
const path = require('path');
const app = express();
const port = 4000;

const serverd = process.env.APP_NAME;

app.get('/', (req, res) => {
    res.sendFile(path.join(__dirname, 'index.html'));
    console.log(`${serverd} is currently running`);

});

app.listen(port, () => {
    console.log(`${serverd} is running on http://localhost:${port}`);
});