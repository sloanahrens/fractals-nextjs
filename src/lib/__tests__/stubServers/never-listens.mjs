// Prints its pid and marker, then never listens until killed.
console.log(`pid=${process.pid}\nstub: never listens`);
setInterval(() => {}, 60_000);
