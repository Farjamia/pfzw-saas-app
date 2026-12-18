const express = require('express');
const axios = require('axios');
const path = require('path');
const ExcelJS = require('exceljs');
const app = express();
const PORT = process.env.PORT || 3000;

app.use(express.static(path.join(__dirname, 'public')));

// --- Helper Functions ---

// Validation function
function validateItem(item) {
    const value = item.BelangEur;
    const name = item.Onderneming;
    
    if (!name || name.trim() === '') return "MISSING NAME";
    if (value === undefined || value === null || value === '') return "MISSING VALUE";
    if (isNaN(Number(value))) return "INVALID NUMBER: " + value;
    if (Number(value) < 0) return "NEGATIVE VALUE: " + value;

    return "OK";
}

// Shared Fetch Logic
async function fetchPFZWData() {
    console.log('Fetching PFZW page...');
    const baseUrl = 'https://www.pfzw.nl/over-pfzw/beleggen-voor-een-goed-pensioen/soorten-beleggingen.html';
    const requestOptions = {
        timeout: 15000,
        headers: {
            'User-Agent': 'Mozilla/5.0 (compatible; PFZW-Data-Extractor/1.0)'
        }
    };
    
    const response = await axios.get(baseUrl, requestOptions);
    const html = response.data;
    
    const regex = /url=["']((?:https?:\/\/www\.pfzw\.nl)?\/[^"']*Equities_corporate_[^"']*\.json)["']/i;
    const match = html.match(regex);
    
    if (!match || !match[1]) {
        throw new Error('Could not find the data URL on the PFZW website.');
    }
    
    const jsonUrl = new URL(match[1], baseUrl).href;
    console.log('Found data URL: ' + jsonUrl);
    
    const jsonResponse = await axios.get(jsonUrl, requestOptions);
    const data = jsonResponse.data;
    return typeof data !== 'object' ? JSON.parse(data) : data;
}

// --- Routes ---

app.get('/api/sector-data', async (req, res) => {
    try {
        const array = await fetchPFZWData();
        const sectorMap = {};
        let grandTotal = 0;

        // Aggregate Data
        array.forEach(item => {
            const sector = item.Sector || 'Unknown';
            const value = Number(item.BelangEur) || 0;
            
            if (value > 0) {
                if (!sectorMap[sector]) sectorMap[sector] = 0;
                sectorMap[sector] += value;
                grandTotal += value;
            }
        });

        // Convert to Array and Sort
        let sortedSectors = Object.keys(sectorMap).map(key => ({
            sector: key,
            value: sectorMap[key]
        })).sort((a, b) => b.value - a.value);

        // Limit to Top 10 + Others for cleaner chart
        if (sortedSectors.length > 10) {
            const top10 = sortedSectors.slice(0, 10);
            const others = sortedSectors.slice(10);
            const otherValue = others.reduce((sum, item) => sum + item.value, 0);
            
            top10.push({ sector: 'Other', value: otherValue });
            sortedSectors = top10;
        }

        // Format for Chart.js
        const chartData = {
            labels: sortedSectors.map(item => item.sector),
            datasets: [{
                label: 'Investment Share (%)',
                data: sortedSectors.map(item => grandTotal > 0 ? ((item.value / grandTotal) * 100).toFixed(2) : '0.00'),
                absoluteValues: sortedSectors.map(item => item.value)
            }]
        };

        res.json(chartData);

    } catch (error) {
        console.error(error);
        res.status(500).json({ error: 'Failed to fetch sector data', details: error.message });
    }
});

app.get('/api/download-data', async (req, res) => {
    try {
        const array = await fetchPFZWData();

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