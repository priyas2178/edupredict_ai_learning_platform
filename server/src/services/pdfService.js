const PDFDocument = require('pdfkit');

function generateStudentReportPDF({
  user,
  profile,
  classGroup,
  semester,
  overallPrediction,
  subjectsData,
  recommendations,
  semesterTrends,
}) {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ margin: 42, size: 'A4' });
    const chunks = [];
    doc.on('data', (c) => chunks.push(c));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);

    const primary = '#0058BE';
    const ink = '#0B1C30';
    const muted = '#424754';

    // Header
    doc.rect(0, 0, doc.page.width, 84).fill('#EFF4FF');
    doc.fillColor(primary).fontSize(20).font('Helvetica-Bold').text('Lumina SPPRS', 42, 24);
    doc
      .fillColor(muted)
      .fontSize(10)
      .font('Helvetica')
      .text('Student Academic Performance & Personalized Learning Report', 42, 50);
    doc
      .fillColor(muted)
      .fontSize(9)
      .text(`Generated: ${new Date().toISOString().slice(0, 10)}`, doc.page.width - 170, 30, {
        width: 128,
        align: 'right',
      });

    doc.moveDown(2);
    doc.y = 104;

    // Profile section
    doc.fillColor(ink).fontSize(13).font('Helvetica-Bold').text('Student Profile');
    doc.moveTo(42, doc.y + 2).lineTo(doc.page.width - 42, doc.y + 2).strokeColor('#C2C6D6').stroke();
    doc.moveDown(0.5);

    doc.fontSize(10).font('Helvetica').fillColor(ink);
    doc.text(`Name: ${user.name}     Register No: ${profile?.registerNo || 'N/A'}`);
    doc.text(`Email: ${user.email}     Class: ${classGroup ? `${classGroup.name} (${classGroup.department})` : 'N/A'}`);
    doc.text(`Semester: ${semester ? `Semester ${semester.number} (${semester.academicYear})` : 'Current'}`);
    doc.text(`Study Goal: ${profile?.studyGoal || 'Not set'}`);
    doc.moveDown(0.8);

    // Estimate Summary
    doc.fillColor(ink).fontSize(13).font('Helvetica-Bold').text('Overall Prediction Summary');
    doc.moveTo(42, doc.y + 2).lineTo(doc.page.width - 42, doc.y + 2).strokeColor('#C2C6D6').stroke();
    doc.moveDown(0.5);

    if (overallPrediction) {
      doc.fontSize(11).font('Helvetica-Bold').fillColor(primary);
      doc.text(
        `Credit-Weighted Estimate: ${overallPrediction.predicted} / 100  (Range: ${overallPrediction.lower}–${overallPrediction.upper})  ·  Category: ${overallPrediction.category}`
      );
      doc
        .fontSize(8.5)
        .font('Helvetica-Oblique')
        .fillColor(muted)
        .text(
          `Model: ${overallPrediction.modelVersion || 'N/A'} (${overallPrediction.dataSource || 'synthetic'} data). Note: Predictions are statistical estimates to support learning and are not the sole basis for any academic decision.`
        );
    } else {
      doc.fontSize(10).font('Helvetica').fillColor(muted).text('Prediction not yet available (missing required inputs).');
    }
    doc.moveDown(0.9);

    // Subject Marks, Attendance & Predictions Table
    doc.fillColor(ink).fontSize(13).font('Helvetica-Bold').text('Subject Breakdown');
    doc.moveTo(42, doc.y + 2).lineTo(doc.page.width - 42, doc.y + 2).strokeColor('#C2C6D6').stroke();
    doc.moveDown(0.5);

    if (!subjectsData || subjectsData.length === 0) {
      doc.fontSize(10).font('Helvetica').fillColor(muted).text('No enrolled subject records available.');
    } else {
      const startX = 42;
      let y = doc.y;
      doc.fontSize(8.5).font('Helvetica-Bold').fillColor(muted);
      doc.text('Subject', startX, y, { width: 155 });
      doc.text('Int', startX + 160, y, { width: 38 });
      doc.text('Asgn', startX + 200, y, { width: 38 });
      doc.text('Prev', startX + 242, y, { width: 38 });
      doc.text('Att%', startX + 284, y, { width: 42 });
      doc.text('Predicted', startX + 332, y, { width: 78 });
      doc.text('Status', startX + 415, y, { width: 95 });
      y += 16;

      doc.font('Helvetica').fontSize(9).fillColor(ink);
      for (const row of subjectsData) {
        if (y > doc.page.height - 90) {
          doc.addPage();
          y = 48;
        }
        doc.text(`${row.code} · ${row.name}`, startX, y, { width: 155 });
        doc.text(row.internal ?? '—', startX + 160, y, { width: 38 });
        doc.text(row.assignment ?? '—', startX + 200, y, { width: 38 });
        doc.text(row.previous ?? '—', startX + 242, y, { width: 38 });
        doc.text(row.attendancePct !== null && row.attendancePct !== undefined ? `${row.attendancePct}%` : '—', startX + 284, y, { width: 42 });
        doc.text(
          row.predicted !== null && row.predicted !== undefined
            ? `${row.predicted} (${row.lower}–${row.upper})`
            : 'N/A',
          startX + 332,
          y,
          { width: 78 }
        );
        doc.text(row.status || '—', startX + 415, y, { width: 95 });
        y += 18;
      }
      doc.y = y + 8;
    }

    // Strengths & Weaknesses
    const strengths = (subjectsData || []).filter((s) => s.status === 'Strong');
    const weaknesses = (subjectsData || []).filter((s) => s.status === 'Weak' || s.category === 'At Risk');

    doc.fillColor(ink).fontSize(12).font('Helvetica-Bold').text('Strengths & Priority Support Areas');
    doc.moveDown(0.3);
    doc.fontSize(9.5).font('Helvetica').fillColor(ink);
    doc.text(
      `Strong Subjects: ${strengths.length ? strengths.map((s) => `${s.code} (${s.score ?? s.predicted})`).join(', ') : 'None yet'}`
    );
    doc.text(
      `Needs Support: ${weaknesses.length ? weaknesses.map((s) => `${s.code} (${s.score ?? s.predicted})`).join(', ') : 'None flagged'}`
    );
    doc.moveDown(0.8);

    // Simple Vector Progress Chart (FR-RPT-02)
    doc.fillColor(ink).fontSize(12).font('Helvetica-Bold').text('Semester Progress Chart');
    doc.moveDown(0.4);
    const chartData = semesterTrends && semesterTrends.length > 0 ? semesterTrends : [];
    if (chartData.length === 0) {
      doc.fontSize(9.5).font('Helvetica').fillColor(muted).text('Progress chart requires at least one graded period.');
    } else {
      const chartX = 48;
      const chartY = doc.y;
      const chartH = 78;
      const barW = 46;
      const gap = 28;
      chartData.slice(-6).forEach((item, idx) => {
        const val = Math.max(0, Math.min(100, Number(item.average || 0)));
        const h = (val / 100) * chartH;
        const bx = chartX + idx * (barW + gap);
        const by = chartY + (chartH - h);
        doc.rect(bx, by, barW, h).fill(item.isPredicted ? '#8B5CF6' : primary);
        doc.fillColor(ink).fontSize(8).text(`${val}%`, bx, by - 11, { width: barW, align: 'center' });
        doc.fillColor(muted).fontSize(8).text(item.label, bx, chartY + chartH + 4, { width: barW, align: 'center' });
      });
      doc.y = chartY + chartH + 24;
    }

    // Recommendations
    if (doc.y > doc.page.height - 150) doc.addPage();
    doc.fillColor(ink).fontSize(12).font('Helvetica-Bold').text('Top Personalized Recommendations');
    doc.moveDown(0.3);
    doc.fontSize(9.5).font('Helvetica').fillColor(ink);
    if (!recommendations || recommendations.length === 0) {
      doc.fillColor(muted).text('No active recommendations available.');
    } else {
      recommendations.slice(0, 8).forEach((r, idx) => {
        doc.text(`${idx + 1}. [${r.priority}] ${r.title} (~${r.estimatedMinutes} min)`);
        doc.fillColor(muted).fontSize(8.5).text(`   Reason: ${r.reason}`);
        doc.fillColor(ink).fontSize(9.5);
      });
    }

    // Footer disclaimer (FR-RPT-05, ML-14, ML-16)
    doc
      .fontSize(8)
      .fillColor(muted)
      .text(
        'Disclaimer: Predictions are statistical estimates intended to guide proactive learning support and must not be used as the sole basis for any academic penalty. Synthetic training data disclosure applies where indicated.',
        42,
        doc.page.height - 52,
        { width: doc.page.width - 84, align: 'center' }
      );

    doc.end();
  });
}

module.exports = { generateStudentReportPDF };
