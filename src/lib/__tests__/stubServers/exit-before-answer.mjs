// Prints its pid and marker, then exits before it ever listens.
console.log(`pid=${process.pid}\nstub: exiting before answering`);
process.exitCode = 1;
