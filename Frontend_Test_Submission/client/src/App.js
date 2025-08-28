import { useState } from "react";
import { TextField, Button, Box, Typography, Grid, Paper } from "@mui/material";
import { log } from "./loggin/loggin.js";
import "./App.css";

const URL_RE = /^(https?:\/\/)[^\s]+$/i;
// here i represent how many row of input
export default function App() {
  const [rows, setRows] = useState(
    Array.from({ length: 1 }, () => ({ url: "", validity: "", code: "" }))
  );
  const [results, setResults] = useState([]);

  const handleChange = (i, key, val) => {
    const next = [...rows];
    next[i][key] = val;
    setRows(next);
  };
  // validate the input from the user
  const validateRow = ({ url, validity, code }) => {
    if (!url || !URL_RE.test(url)) return "Enter a valid URL like http or https";
    if (validity && !/^\d+$/.test(validity)) return "give a integer value";
    if (code && !/^[a-z0-9]+$/i.test(code)) return "Shortcode must be alphanumeric";
    return null;
  };

  const submit = async () => {
    await log("frontend", "info", "ui", "submit clicked");

    const payloads = rows
      .map(r => ({ url: r.url.trim(), validity: r.validity ? parseInt(r.validity, 10) : undefined, shortcode: r.code.trim() || undefined }))
      .filter(p => p.url);

    for (const p of payloads) {
      const err = validateRow({ url: p.url, validity: p.validity?.toString() ?? "", code: p.shortcode ?? "" });
      if (err) {
        await log("frontend", "warn", "validation", err);
        alert(err);
        return;
      }
    }
    try {
      const api = (path) => `http://localhost:4000${path}`;
      const calls = payloads.map(p =>
        fetch(api("/shorturls"), {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(p),
        })
          .then(async (r) => {
            if (!r.ok) {
              const body = await r.json().catch(() => ({}));
              throw new Error(`${r.status} ${body.error || "error"}`);
            }
            return r.json();
          })
          .then(async (data) => {
            await log("frontend", "info", "api", `created ${data.shortLink}`);
            return data;
          })
      );

      const out = await Promise.allSettled(calls);
      const ok = out
        .filter(x => x.status === "fulfilled")
        .map(x => x.value);

      const errs = out.filter(x => x.status === "rejected");
      for (const e of errs) {
        await log("frontend", "error", "api", `create failed: ${e.reason?.message || e}`);
      }

      setResults(ok);
    } catch (e) {
      await log("frontend", "error", "ui", `submit failed: ${e.message}`);
      alert("Something went wrong while creating links.");
    }
  };

  return (
    <Box sx={{ p: 3, maxWidth: 1000, mx: "auto" }}>
      <Typography variant="h4" gutterBottom className="text-head">URL Shortener</Typography>
      <Typography variant="body2" sx={{ mb: 2 }}>
        Click URL shortener to create short URLs. Optionally set validity (in minutes) and a custom shortcode.
      </Typography>

      <Grid container spacing={2}>
        {rows.map((r, i) => (
          <Grid item xs={12} md={12}  key={i}>
            <Paper sx={{ p: 2 }}>
              <Grid container spacing={1}>
                <Grid item xs={12} md={12}>
                  <TextField
                    label="Long URL"
                    fullWidth
                    value={r.url}
                    onChange={(e) => handleChange(i, "url", e.target.value)}
                  />
                </Grid>
                <Grid item xs={6} md={3}>
                  <TextField
                    label="Validity (min, optional)"
                    fullWidth
                    value={r.validity}
                    onChange={(e) => handleChange(i, "validity", e.target.value)}
                  />
                </Grid>
                <Grid item xs={6} md={3}>
                  <TextField
                    label="Shortcode (optional)"
                    fullWidth
                    value={r.code}
                    onChange={(e) => handleChange(i, "code", e.target.value)}
                  />
                </Grid>
              </Grid>
            </Paper>
          </Grid>
        ))}
      </Grid>

      <Box sx={{ mt: 2, display: "flex", gap: 2 }}>
        <Button variant="contained" onClick={submit}>Shorten</Button>
      </Box>

      {results.length > 0 && (
        <Box sx={{ mt: 3 }}>
          <Typography variant="h6" gutterBottom>Results</Typography>
          {results.map((r, idx) => (
            <Paper key={idx} sx={{ p: 2, mb: 1 }}>
              <Typography variant="body1">
                Short Link: <a href={r.shortLink} target="_blank" rel="noreferrer">{r.shortLink}</a>
              </Typography>
              <Typography variant="caption">Expires: {r.expiry}</Typography>
            </Paper>
          ))}
        </Box>
      )}
    </Box>
  );
}
