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
    const name = item.Onderneming;
    
    // Check for critical missing identity data
    if (!name || name.trim() === '') {
        return "MISSING NAME";
    }

    // Check if value exists and is a valid number
    if (value === undefined || value === null || value === '') {
        return "MISSING VALUE";
    }
    
    if (isNaN(Number(value))) {
        return "INVALID NUMBER: " + value;
    }

    if (Number(value) < 0) {
        return "NEGATIVE VALUE: " + value;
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
        const array = typeof data !== 'object' ? JSON.parse(data) : data;

        // Create a new Workbook
        const workbook = new ExcelJS.Workbook();
        
        // --- SHEET 1: SUMMARY ---
        const summarySheet = workbook.addWorksheet('Summary');
        summarySheet.columns = [
            { header: 'Metric', key: 'metric', width: 30 },
            { header: 'Value', key: 'value', width: 40 }
        ];
        summarySheet.getRow(1).font = { bold: true };

        // --- SHEET 2: DATA ---
        const dataSheet = workbook.addWorksheet('Investments');
        dataSheet.columns = [
            { header: 'Onderneming', key: 'Onderneming', width: 40 },
            { header: 'Land', key: 'Land', width: 20 },
            { header: 'Sector', key: 'Sector', width: 30 },
            { header: 'Belang EUR', key: 'Belang_EUR', width: 20 },
            { header: 'Validation Status', key: 'Validation_Status', width: 20 }
        ];
        dataSheet.getRow(1).font = { bold: true };

        let errorCount = 0;
        let totalValue = 0;

        // Process Data
        for (let i = 0; i < array.length; i++) {
            const item = array[i];
            const status = validateItem(item);
            const value = Number(item.BelangEur) || 0;

            if (status !== "OK") {
                errorCount++;
            } else {
                totalValue += value;
            }

            dataSheet.addRow({
                Onderneming: item.Onderneming || '',
                Land: item.Land || '',
                Sector: item.Sector || '',
                Belang_EUR: value,
                Validation_Status: status
            });
        }

        // Populate Summary Sheet
        const recordCount = array.length;
        const integrityStatus = (recordCount > 100 && errorCount < (recordCount * 0.1)) ? "PASS" : "WARNING - CHECK DATA";
        
        summarySheet.addRow({ metric: 'Extraction Date', value: new Date().toISOString().split('T')[0] });
        summarySheet.addRow({ metric: 'Total Records Fetched', value: recordCount });
        summarySheet.addRow({ metric: 'Total Investment Value', value: '€ ' + totalValue.toLocaleString('nl-NL') });
        summarySheet.addRow({ metric: 'Rows with Errors', value: errorCount });
        summarySheet.addRow({ metric: 'Data Integrity Check', value: integrityStatus });

        // Highlight the status row
        const statusRow = summarySheet.getRow(6);
        statusRow.getCell(2).font = { bold: true, color: { argb: integrityStatus === 'PASS' ? 'FF008000' : 'FFFF0000' } };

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
