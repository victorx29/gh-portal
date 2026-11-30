const path = require('path'), CFB = require('cfb'), JSZip = require('jszip');
const { PDFDocument } = require('pdf-lib');
const { E, nombreArchivo } = require('../util');

const MIME = {
  '.pdf': 'application/pdf', '.doc': 'application/msword',
  '.docx': 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  '.jpeg': 'image/jpeg', '.jpg': 'image/jpeg', '.png': 'image/png'
};
const EXTENSIONES = Object.keys(MIME);
const PNG = Buffer.from('89504e470d0a1a0a', 'hex'), OLE = Buffer.from('d0cf11e0a1b11ae1', 'hex');

async function validarArchivo(file, limite) {
  if (!file?.buffer?.length) throw E(400, 'Selecciona un archivo con contenido');
  if (file.buffer.length > limite * 1024 * 1024) throw E(400, `El archivo supera ${limite} MB`);
  const nombre = nombreArchivo(file).split(/[\\/]/).pop().replace(/[\u0000-\u001f\u007f]/g, '');
  const ext = path.extname(nombre).toLowerCase(), data = file.buffer;
  if (!Object.hasOwn(MIME, ext)) throw E(400, 'Usa PDF, DOC, DOCX, JPG, JPEG o PNG');
  if (nombre.length > 255) throw E(400, 'El nombre del archivo admite hasta 255 caracteres');
  const invalido = () => E(400, 'El contenido del archivo no corresponde a un ' + ext.slice(1).toUpperCase() + ' válido');
  const protegido = () => E(400, 'No se admiten archivos protegidos por contraseña');
  if (ext === '.pdf') {
    if (data.subarray(0, 5).toString() !== '%PDF-') throw invalido();
    let pdf;
    try { pdf = await PDFDocument.load(data, { ignoreEncryption: true, updateMetadata: false, throwOnInvalidObject: true }); }
    catch (_) { throw invalido(); }
    if (pdf.isEncrypted) throw protegido();
    try { pdf.getPages(); } catch (_) { throw invalido(); }
  } else if (ext === '.doc') {
    if (!data.subarray(0, 8).equals(OLE)) throw invalido();
    let contenedor;
    try { contenedor = CFB.read(data, { type: 'buffer' }); } catch (_) { throw invalido(); }
    if (CFB.find(contenedor, '/EncryptedPackage') || CFB.find(contenedor, '/EncryptionInfo')) throw protegido();
    const word = CFB.find(contenedor, '/WordDocument');
    const fib = word?.content && Buffer.from(word.content);
    if (!fib || fib.length < 32 || fib.readUInt16LE(0) !== 0xa5ec) throw invalido();
    // MS-DOC FibBase: fEncrypted (bit 8) y fObfuscated (bit 15).
    if (fib.readUInt16LE(10) & 0x8100) throw protegido();
  } else if (ext === '.docx') {
    if (data.subarray(0, 8).equals(OLE)) throw protegido();
    let zip;
    try { zip = await JSZip.loadAsync(data); }
    catch (e) { throw /encrypt/i.test(e.message) ? protegido() : invalido(); }
    if (!zip.file('[Content_Types].xml') || !zip.file('word/document.xml')) throw invalido();
  } else if (ext === '.png') {
    if (data.length < 33 || !data.subarray(0, 8).equals(PNG) || data.toString('ascii', 12, 16) !== 'IHDR') throw invalido();
  } else if (data.length < 4 || data[0] !== 0xff || data[1] !== 0xd8 || data[2] !== 0xff
    || data[data.length - 2] !== 0xff || data[data.length - 1] !== 0xd9) throw invalido();
  return { nombre, mime: MIME[ext], size: data.length };
}
module.exports = { EXTENSIONES, validarArchivo };
