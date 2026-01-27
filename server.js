const express = require('express');
const axios = require('axios');
const path = require('path');
const ExcelJS = require('exceljs');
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
        
        // Create a new Workbook and Worksheet
        const workbook = new ExcelJS.Workbook();
        const worksheet = workbook.addWorksheet('Investments');

        // Define Columns
        worksheet.columns = [
            { header: 'Onderneming', key: 'Onderneming', width: 40 },
            { header: 'Land', key: 'Land', width: 20 },
            { header: 'Sector', key: 'Sector', width: 30 },
            { header: 'Belang EUR', key: 'Belang_EUR', width: 15 },
            { header: 'Validation Status', key: 'Validation_Status', width: 15 }
        ];

        // Style the header row
        worksheet.getRow(1).font = { bold: true };

        let errorCount = 0;
        const array = typeof data !== 'object' ? JSON.parse(data) : data;

        // Add Data Rows
        for (let i = 0; i < array.length; i++) {
            const item = array[i];
            const status = validateItem(item);
            if (status !== "OK") errorCount++;

            worksheet.addRow({
                Onderneming: item.Onderneming || '',
                Land: item.Land || '',
                Sector: item.Sector || '',
                Belang_EUR: Number(item.BelangEur) || 0,
                Validation_Status: status
            });
        }

        if (errorCount > 0) {
            console.warn(`Validation warning: ${errorCount} rows have suspicious values.`);
        }
        
        // Set headers for file download
        res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
        res.setHeader('Content-Disposition', 'attachment; filename=PFZW_Latest_Investments.xlsx');

        // Write to response
        await workbook.xlsx.write(res);
        res.end();

    } catch (error) {
        console.error(error);
        res.status(500).json({ error: 'Failed to fetch data', details: error.message });
    }
});

app.listen(PORT, () => {
    console.log('PFZW SaaS App running at http://localhost:' + PORT);
});
