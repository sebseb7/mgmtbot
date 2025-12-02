import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const outputFile = path.join(__dirname, 'docs', 'complete-sourcecode.txt');
const srcDir = path.join(__dirname, 'src');

function getAllSourceFiles(dir, list = []) {
    fs.readdirSync(dir).forEach(file => {
        const p = path.join(dir, file);
        fs.statSync(p).isDirectory() ? getAllSourceFiles(p, list) : file.endsWith('.js') && list.push(p);
    });
    return list;
}

try {
    const files = getAllSourceFiles(srcDir).sort();
    let out = files.map(f => `// ${path.relative(__dirname, f)}\n${fs.readFileSync(f, 'utf8')}\n`).join('\n');
    fs.mkdirSync(path.dirname(outputFile), { recursive: true });
    fs.writeFileSync(outputFile, out, 'utf8');
    console.log(`✓ ${files.length} files`);
} catch (e) {
    console.error('Error:', e);
    process.exit(1);
}
