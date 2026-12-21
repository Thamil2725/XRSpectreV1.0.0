import PDFDocument from 'pdfkit';
import { formatDateTime, formatDuration } from '../../lib/format.js';

// Renders an attempt report (services/attemptReport.js) as a one-or-more
// page A4 PDF: the student's details, three summary cards, then one card per
// question with just its name and score.

// Mirrors the app's purple palette (apps/web/src/index.css tokens).
const COLORS = {
  accent: '#6B4EA8',
  accentSoft: '#EDE8F6',
  dark: '#2B2046',
  muted: '#705C97',
  white: '#ffffff',
  page: '#F6F3FB',
  card: '#ffffff',
  stripe: '#F3EFFA',
  line: '#D2C8E5',
  solved: '#3F9B7B',
};
const STATUS_COLORS = {
  PASSED: { bg: '#E3F2EC', fg: '#2C7A5D' },
  PARTIAL: { bg: '#EFE9F9', fg: '#523884' },
  FAILED: { bg: '#FCEFF4', fg: '#9C3457' },
};

const MARGIN_X = 44;
const RADIUS = 8;
const PAGE_BOTTOM = 740;
const QUESTION_CARD_HEIGHT = 36;

const plural = (count, word) => `${count} ${word}${count === 1 ? '' : 's'}`;

function scoreStyle(score, points) {
  if (points > 0 && score >= points) return STATUS_COLORS.PASSED;
  return score > 0 ? STATUS_COLORS.PARTIAL : STATUS_COLORS.FAILED;
}

function drawHeader(doc, report, width) {
  doc.rect(0, 0, doc.page.width, doc.page.height).fill(COLORS.page);
  doc.rect(0, 0, doc.page.width, 4).fill(COLORS.accent);

  const { student } = report;
  doc.fontSize(18).fillColor(COLORS.dark).font('Helvetica-Bold').text(report.testTitle, MARGIN_X, 30);

  // Student identity: name + email on their own lines.
  const nameY = doc.y + 8;
  doc.fontSize(11).font('Helvetica-Bold').fillColor(COLORS.dark).text(student.name || 'Student', MARGIN_X, nameY);
  doc.fontSize(8).font('Helvetica').fillColor(COLORS.muted).text(student.email || '', MARGIN_X, nameY + 14);

  // Labelled details row: department, college and batch.
  const details = [
    ['Department', student.department],
    ['College', student.institution],
    ['Batch', student.batch],
  ];
  const cellWidth = width / details.length;
  const detailsY = nameY + 32;
  details.forEach(([label, value], i) => {
    const x = MARGIN_X + i * cellWidth;
    doc.fontSize(6.5).font('Helvetica-Bold').fillColor(COLORS.muted)
      .text(label.toUpperCase(), x, detailsY, { width: cellWidth - 8 });
    doc.fontSize(9).font('Helvetica-Bold').fillColor(COLORS.dark)
      .text(value || '—', x, detailsY + 9, { width: cellWidth - 8 });
  });

  doc.y = detailsY + 26;
}

function drawSummary(doc, report, width) {
  const { attempt, questionDetails } = report;
  const solved = questionDetails.filter((q) => q.bestScore > 0 && q.bestScore >= q.points).length;
  const durationSecs = attempt.startedAt && attempt.submittedAt
    ? Math.floor((attempt.submittedAt - attempt.startedAt) / 1000)
    : 0;

  const top = doc.y;
  const cardWidth = (width - 16) / 3;
  const cards = [
    { value: `${attempt.totalScore ?? 0} / ${attempt.totalPoints}`, label: 'Score', color: COLORS.accent },
    { value: `${solved} / ${questionDetails.length}`, label: 'Solved', color: COLORS.solved },
    { value: formatDuration(durationSecs), label: 'Duration', color: COLORS.dark },
  ];
  cards.forEach((card, i) => {
    const x = MARGIN_X + i * (cardWidth + 8);
    doc.roundedRect(x, top, cardWidth, 48, RADIUS).fill(COLORS.card);
    doc.fontSize(16).font('Helvetica-Bold').fillColor(card.color)
      .text(card.value, x, top + 8, { width: cardWidth, align: 'center' });
    doc.fontSize(7).font('Helvetica').fillColor(COLORS.muted)
      .text(card.label.toUpperCase(), x, top + 30, { width: cardWidth, align: 'center' });
  });
  doc.y = top + 60;

  if (attempt.warningCount > 0) {
    doc.fontSize(7).font('Helvetica-Bold').fillColor(STATUS_COLORS.FAILED.fg)
      .text(plural(attempt.warningCount, 'warning'), MARGIN_X, doc.y - 4, { width, align: 'right' });
  }
  doc.moveDown(0.3);

  const dividerY = doc.y;
  doc.moveTo(MARGIN_X, dividerY).lineTo(MARGIN_X + width, dividerY).strokeColor(COLORS.line).lineWidth(0.5).stroke();
  doc.y = dividerY + 10;
}

// One compact card per question: its name and the best score earned.
function drawQuestion(doc, question, index, width) {
  if (doc.y + QUESTION_CARD_HEIGHT + 10 > PAGE_BOTTOM) doc.addPage();

  const cardY = doc.y;
  doc.roundedRect(MARGIN_X, cardY, width, QUESTION_CARD_HEIGHT, RADIUS).fill(COLORS.card);

  doc.fontSize(9.5).font('Helvetica-Bold').fillColor(COLORS.dark)
    .text(`Q${index + 1}. ${question.title}`, MARGIN_X + 14, cardY + 13, {
      width: width - 120,
      lineBreak: false,
      ellipsis: true,
    });

  const badge = scoreStyle(question.bestScore, question.points);
  const badgeWidth = 64;
  const badgeX = MARGIN_X + width - badgeWidth - 12;
  doc.roundedRect(badgeX, cardY + 8, badgeWidth, 20, 5).fill(badge.bg);
  doc.fontSize(8).font('Helvetica-Bold').fillColor(badge.fg)
    .text(`${question.bestScore} / ${question.points}`, badgeX, cardY + 14, { width: badgeWidth, align: 'center' });

  doc.y = cardY + QUESTION_CARD_HEIGHT + 8;
}

/** Streams the report as a PDF download into `res`. */
export function sendAttemptPdf(res, report) {
  const doc = new PDFDocument({ margin: 40, size: 'A4', bufferPages: true });
  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader('Content-Disposition', `attachment; filename="attempt_${report.attempt.id}.pdf"`);
  doc.pipe(res);

  const width = doc.page.width - MARGIN_X * 2;
  drawHeader(doc, report, width);
  drawSummary(doc, report, width);
  report.questionDetails.forEach((question, i) => drawQuestion(doc, question, i, width));

  if (doc.y + 14 > PAGE_BOTTOM) doc.addPage();
  doc.moveDown(0.3);
  doc.fontSize(6).font('Helvetica').fillColor(COLORS.muted)
    .text(`Generated on ${formatDateTime(new Date())}`, MARGIN_X, doc.y, { width, align: 'center' });

  doc.end();
}
