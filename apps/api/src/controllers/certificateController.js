import crypto from 'node:crypto';
import PDFDocument from 'pdfkit';
import { z } from 'zod';
import { prisma } from '../config/prisma.js';
import { asyncHandler, HttpError } from '../middleware/errorHandler.js';
import { formatDate } from '../lib/format.js';

const id = z.string().trim().min(1).max(64);

const issueCertificateSchema = z.object({
  studentId: id,
  title: z.string().trim().min(1).max(200),
  testId: id.optional().nullable(),
  batchId: id.optional().nullable(),
});

const STUDENT_WITH_USER = { student: { include: { user: { select: { name: true, email: true } } } } };

function generateCertNumber() {
  return `CERT-${crypto.randomBytes(6).toString('hex').toUpperCase()}`;
}

export const listCertificates = asyncHandler(async (req, res) => {
  const where = req.query.studentId ? { studentId: req.query.studentId } : {};
  const certificates = await prisma.certificate.findMany({
    where,
    include: STUDENT_WITH_USER,
    orderBy: { issuedAt: 'desc' },
  });
  res.json(certificates);
});

export const issueCertificate = asyncHandler(async (req, res) => {
  const data = issueCertificateSchema.parse(req.body ?? {});
  const student = await prisma.student.findUnique({ where: { id: data.studentId }, select: { id: true } });
  if (!student) throw new HttpError(404, 'Student not found.');

  const certificate = await prisma.certificate.create({
    data: {
      studentId: data.studentId,
      title: data.title,
      certNumber: generateCertNumber(),
      issuedBy: req.user.userId,
      testId: data.testId || null,
      batchId: data.batchId || null,
    },
    include: STUDENT_WITH_USER,
  });
  res.status(201).json(certificate);
});

export const revokeCertificate = asyncHandler(async (req, res) => {
  const { count } = await prisma.certificate.updateMany({ where: { id: req.params.id }, data: { revoked: true } });
  if (count === 0) throw new HttpError(404, 'Certificate not found.');
  res.status(204).send();
});

function renderCertificatePdf(certificate, res) {
  const { student } = certificate;
  const doc = new PDFDocument({ size: 'A4', layout: 'landscape', margin: 50 });
  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader('Content-Disposition', `attachment; filename="certificate_${certificate.certNumber}.pdf"`);
  doc.pipe(res);

  const centered = { align: 'center' };
  doc.fontSize(28).text('Certificate of Completion', centered);
  doc.moveDown();
  doc.fontSize(14).text('This is to certify that', centered);
  doc.moveDown(0.5);
  doc.fontSize(22).text(student.user.name, centered);
  doc.moveDown(0.5);
  doc.fontSize(14).text(`has successfully completed ${certificate.title}`, centered);
  doc.moveDown();
  if (student.institution?.name) doc.fontSize(12).text(`Institution: ${student.institution.name}`, centered);
  if (student.batch?.name) doc.fontSize(12).text(`Batch: ${student.batch.name}`, centered);
  doc.moveDown();
  doc.fontSize(10).text(`Certificate No: ${certificate.certNumber}`, centered);
  doc.fontSize(10).text(`Issued on: ${formatDate(certificate.issuedAt)}`, centered);

  doc.end();
}

// Shared by admins (any certificate) and students (only their own).
export const downloadCertificate = asyncHandler(async (req, res) => {
  const certificate = await prisma.certificate.findUnique({
    where: { id: req.params.id },
    include: {
      student: {
        include: {
          user: { select: { name: true } },
          institution: { select: { name: true } },
          batch: { select: { name: true } },
        },
      },
    },
  });

  // Same 404 for "missing" and "not yours" so certificate IDs can't be probed.
  const isOwnCertificate = req.user.role !== 'STUDENT' || certificate?.studentId === req.user.studentId;
  if (!certificate || !isOwnCertificate) throw new HttpError(404, 'Certificate not found.');
  if (certificate.revoked) throw new HttpError(410, 'This certificate has been revoked.');

  renderCertificatePdf(certificate, res);
});

// Student-facing: list own certificates.
export const listMyCertificates = asyncHandler(async (req, res) => {
  const certificates = await prisma.certificate.findMany({
    where: { studentId: req.user.studentId, revoked: false },
    orderBy: { issuedAt: 'desc' },
  });
  res.json(certificates);
});
