const axios = require('axios');

async function fetchPFZWData() {
    console.log('Fetching PFZW page...');
    const baseUrl = 'https://www.pfzw.nl/over-pfzw/beleggen-voor-een-goed-pensioen/soorten-beleggingen.html';
    
    try {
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
        let data = jsonResponse.data;
        if (typeof data !== 'object') data = JSON.parse(data);
        return data;
    } catch (error) {
        console.error('Error fetching data:', error.message);
        process.exit(1);
    }
}

async function verify() {
    const array = await fetchPFZWData();
    const sectorMap = {};
    let grandTotal = 0;

    array.forEach(item => {
        const sector = item.Sector || 'Unknown';
        const value = Number(item.BelangEur) || 0;
        
        if (value > 0) {
            if (!sectorMap[sector]) sectorMap[sector] = 0;
            sectorMap[sector] += value;
            grandTotal += value;
        }
    });

    console.log('\n--- Sector Percentage Verification ---');
    console.log(`Total Value: €${grandTotal.toLocaleString('nl-NL')}`);
    console.log(`Total Records: ${array.length}`);
    console.log('--------------------------------------');

    const sortedSectors = Object.keys(sectorMap).map(key => ({
        sector: key,
        value: sectorMap[key],
        percentage: (sectorMap[key] / grandTotal) * 100
    })).sort((a, b) => b.value - a.value);

    let sumPercentage = 0;
    sortedSectors.forEach(s => {
        console.log(`${s.sector.padEnd(40)}: ${s.percentage.toFixed(2)}% (€${s.value.toLocaleString('nl-NL')})`);
        sumPercentage += s.percentage;
    });

    console.log('--------------------------------------');
    console.log(`Sum of Percentages: ${sumPercentage.toFixed(2)}%`);
    
    if (Math.abs(sumPercentage - 100) < 0.01) {
        console.log('Verification SUCCESS: Percentages total 100%.');
    } else {
        console.log('Verification WARNING: Percentages do not total 100%.');
    }
}

verify();
