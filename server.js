const express = require('express');
const cors = require('cors');
const https = require('https');

const app = express();
const PORT = process.env.PORT || 3001;

// CORS — permite o frontend ONIK acessar
app.use(cors({
  origin: ['https://relojoariaonik-fdc9c.web.app', 'http://localhost:5500', 'http://127.0.0.1:5500'],
  methods: ['GET', 'POST', 'PUT', 'DELETE'],
  allowedHeaders: ['Content-Type', 'Authorization', 'Accept']
}));

app.use(express.json({ limit: '5mb' }));

// Health check
app.get('/', (req, res) => {
  res.json({ status: 'ok', service: 'ONIK Melhor Envio Proxy', timestamp: new Date().toISOString() });
});

// Proxy genérico para Melhor Envio API
// Rota: /me/* → https://api.melhorenvio.com.br/api/v2/*
app.all('/me/*', async (req, res) => {
  const path = req.params[0]; // tudo depois de /me/
  const token = req.headers.authorization;

  if (!token) {
    return res.status(401).json({ error: 'Token não fornecido. Envie Authorization: Bearer ...' });
  }

  const url = `https://api.melhorenvio.com.br/api/v2/${path}`;
  const method = req.method;

  const options = {
    method,
    headers: {
      'Authorization': token,
      'Accept': 'application/json',
      'Content-Type': 'application/json',
      'User-Agent': 'ONIK Relojoaria (jairlemos29@gmail.com)'
    }
  };

  try {
    const body = ['POST', 'PUT', 'PATCH'].includes(method) ? JSON.stringify(req.body) : null;

    const proxyRes = await new Promise((resolve, reject) => {
      const proxyReq = https.request(url, options, (response) => {
        let data = '';
        response.on('data', chunk => data += chunk);
        response.on('end', () => resolve({ status: response.statusCode, data, headers: response.headers }));
      });
      proxyReq.on('error', reject);
      if (body) proxyReq.write(body);
      proxyReq.end();
    });

    res.status(proxyRes.status);
    try {
      res.json(JSON.parse(proxyRes.data));
    } catch {
      res.send(proxyRes.data);
    }
  } catch (err) {
    console.error('Proxy error:', err.message);
    res.status(502).json({ error: 'Falha ao conectar com Melhor Envio', detail: err.message });
  }
});

// Atalho: cotação de frete
app.post('/cotacao', async (req, res) => {
  const token = req.headers.authorization;
  if (!token) return res.status(401).json({ error: 'Token não fornecido' });

  const { cepOrigem, cepDestino, peso, altura, largura, comprimento, valorDeclarado } = req.body;

  const payload = {
    from: { postal_code: cepOrigem || '20040020' },
    to: { postal_code: cepDestino },
    products: [{
      id: 'relogio',
      width: largura || 15,
      height: altura || 10,
      length: comprimento || 20,
      weight: peso || 0.5,
      insurance_value: valorDeclarado || 100,
      quantity: 1
    }]
  };

  const url = 'https://api.melhorenvio.com.br/api/v2/me/shipment/calculate';

  try {
    const body = JSON.stringify(payload);
    const proxyRes = await new Promise((resolve, reject) => {
      const proxyReq = https.request(url, {
        method: 'POST',
        headers: {
          'Authorization': token,
          'Accept': 'application/json',
          'Content-Type': 'application/json',
          'User-Agent': 'ONIK Relojoaria (jairlemos29@gmail.com)'
        }
      }, (response) => {
        let data = '';
        response.on('data', chunk => data += chunk);
        response.on('end', () => resolve({ status: response.statusCode, data }));
      });
      proxyReq.on('error', reject);
      proxyReq.write(body);
      proxyReq.end();
    });

    const result = JSON.parse(proxyRes.data);
    // Filtrar só serviços disponíveis
    const disponiveis = Array.isArray(result)
      ? result.filter(s => !s.error).map(s => ({
          id: s.id,
          nome: s.name,
          empresa: s.company?.name || '—',
          preco: s.custom_price || s.price,
          prazo: s.custom_delivery_time || s.delivery_time,
          prazoRange: s.delivery_range ? `${s.delivery_range.min}-${s.delivery_range.max} dias` : `${s.custom_delivery_time || s.delivery_time} dias`
        }))
      : [];

    res.json({ cotacoes: disponiveis });
  } catch (err) {
    res.status(502).json({ error: 'Falha na cotação', detail: err.message });
  }
});

app.listen(PORT, () => {
  console.log(`ONIK Melhor Envio Proxy rodando na porta ${PORT}`);
});
