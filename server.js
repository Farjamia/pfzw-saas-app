const express = require('express');
const axios = require('axios');
const path = require('path');
const app = express();
const PORT = 3000;

app.use(express.static('public'));

function convertToCSV(objArray) {
    const array = typeof objArray !== 'object' ? JSON.parse(objArray) : objArray;
    let str = '';
    
    const headers = ['Onderneming', 'Land', 'Sector', 'Belang_EUR'];
    str += headers.join(',') + '\r\n';

    for (let i = 0; i < array.length; i++) {
        let line = '';
        const item = array[i];
        
        const onderneming = (item.Onderneming || '').replace(/"/g, '""');
        const land = (item.Land || '').replace(/"/g, '""');
        const sector = (item.Sector || '').replace(/"/g, '""');
        const belang = item.BelangEur || 0;

        const row = [
            '\"' + onderneming + '\"',
            '\"' + land + '\"',
            '\"' + sector + '\"',
            belang
        ];
        
        str += row.join(',') + '\r\n';
    }
    return str;
}

app.get('/api/download-data', async (req, res) => {
    try {
        console.log('Fetching PFZW page...');
        const baseUrl = 'https://www.pfzw.nl/over-pfzw/beleggen-voor-een-goed-pensioen/soorten-beleggingen.html';
        
        const response = await axios.get(baseUrl);
        const html = response.data;
        
        const regex = /url="(https:\/\/www\.pfzw\.nl\/.*?Equities_corporate_.*?\.json)"/;
        const match = html.match(regex);
        
        if (!match || !match[1]) {
            throw new Error('Could not find the data URL on the PFZW website.');
        }
        
        const jsonUrl = match[1];
        console.log('Found data URL: ' + jsonUrl);
        
        const jsonResponse = await axios.get(jsonUrl);
        const data = jsonResponse.data;
        
        const csv = convertToCSV(data);
        
        res.header('Content-Type', 'text/csv');
        res.attachment('PFZW_Latest_Investments.csv');
        return res.send(csv);

    } catch (error) {
        console.error(error);
        res.status(500).json({ error: 'Failed to fetch data', details: error.message });
    }
});

app.listen(PORT, () => {
    console.log('PFZW SaaS App running at http://localhost:' + PORT);
});
