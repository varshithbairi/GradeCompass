// Fictional record used by the tests. Codes, names and the student are made up.
const c = (code, credits, type, grade, name = `Course ${code}`) => ({code, name, credits: String(credits), type, grade});

export const sampleTerms = [
  {term: 'JUL-NOV 2030', courses: [
    c('XA1010', 3, 'Departmental Core Theory', 'B'),
    c('XA1020', 3, 'Basic Sciences', 'F'),            // failed core, cleared next term
    c('XA1030', 2, 'Free Elective', 'A'),
    c('XA1040', 1, 'Additional', 'A+'),               // never counted
    c('XA1050', 1, 'Additional', null)                // ungraded Additional (e.g. NSS)
  ]},
  {term: 'JAN-JUN 2031', courses: [
    c('XA1020', 3, 'Basic Sciences', 'A-'),           // backlog cleared
    c('XA2010', 3, 'Departmental Elective', 'C'),
    c('XA2020', 1, 'Basic Sciences', 'P'),            // older pass grade: 2 points
    c('XA2030', 2, 'Liberal Arts Elective', 'F'),     // failed elective, never retaken
    c('XA2040', 2, 'Departmental Elective', null)     // grade hidden: feedback not submitted
  ]},
  {term: 'JUL-NOV 2031', courses: [
    c('XA3010', 3, 'Departmental Core Theory', null),
    c('XA3020', 1, 'Free Elective', '—')
  ]}
];

export const sampleRecord = {
  profile: {name: 'Test Student', rollNo: 'XX00TEST0000'},
  capturedAt: '2031-08-01T10:00:00.000Z',
  terms: sampleTerms,
  allTerms: sampleTerms,
  options: {sgpa: true, cgpa: true}
};

// Course feedback page for the current feedback semester (fictional).
export const sampleFeedback = {
  term: 'JUL-NOV 2031',
  courses: [
    {code: 'XA3010', status: '', category: 'Theory', opens: '01 Nov 2031', closes: '10 Nov 2031'},
    {code: 'XA3020', status: 'Submitted', category: 'Theory', opens: '01 Nov 2031', closes: '10 Nov 2031'}
  ]
};
