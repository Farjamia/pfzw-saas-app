const express = require('express');
const axios = require('axios');
const path = require('path');
const app = express();
const PORT = process.env.PORT || 3000;

app.use(express.static('public'));

// Validation function to check if the data is correct
function validateItem(item) {
    const value = item.BelangEur;
    
    // Check if value exists and is a valid number
    if (value === undefined || value === null || value === '') {
        return "Missing Value";
    }
    
    if (isNaN(Number(value))) {
        return "Not a Number: " + value;
    }

    if (Number(value) < 0) {
        return "Negative Value: " + value;
    }

    return "OK";
}

function convertToCSV(objArray) {
    const array = typeof objArray !== 'object' ? JSON.parse(objArray) : objArray;
    let str = '';
    
    // Added Validation_Status to headers
    const headers = ['Onderneming', 'Land', 'Sector', 'Belang_EUR', 'Validation_Status'];
    str += headers.join(',') + '\r\n';

    let errorCount = 0;

    for (let i = 0; i < array.length; i++) {
        const item = array[i];
        
        const status = validateItem(item);
        if (status !== "OK") errorCount++;

        const onderneming = (item.Onderneming || '').replace(/"/g, '""');
        const land = (item.Land || '').replace(/"/g, '""');
        const sector = (item.Sector || '').replace(/"/g, '""');
        const belang = item.BelangEur || 0;

        const row = [
            '\"' + onderneming + '\"',
            '\"' + land + '\"',
            '\"' + sector + '\"',
            belang,
            '\"' + status + '\"'
        ];
        
        str += row.join(',') + '\r\n';
    }
    
    if (errorCount > 0) {
        console.warn(`Validation warning: ${errorCount} rows have suspicious values.`);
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
