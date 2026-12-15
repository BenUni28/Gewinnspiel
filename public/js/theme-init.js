// Runs as the first element of <body> so the saved theme applies before paint.
// Kept in its own file because the CSP blocks inline scripts.
if (localStorage.getItem('gw_theme') === 'light') document.body.classList.add('light-mode');
