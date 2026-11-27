window.parseQuizFile = function (text) {
  const questions = [];
  let currentQuestion = null;
  let questionLine = 0;
  let title = null;
  let choices = [];

  function finishQuestion() {
    if (!currentQuestion) {
      return;
    }

    if (choices.length !== 4) {
      throw new Error(`Question on line ${questionLine} must have exactly four choices.`);
    }

    const correctChoices = choices.filter((choice) => choice.correct);
    if (correctChoices.length !== 1) {
      throw new Error(`Question on line ${questionLine} must have exactly one correct choice marked C.`);
    }

    questions.push({
      question: currentQuestion,
      options: choices.map((choice) => choice.text),
      answer: correctChoices[0].text
    });
    choices = [];
  }

  text.split(/\r?\n/).forEach((rawLine, index) => {
    const line = rawLine.trim();
    const lineNumber = index + 1;
    if (!line || line.startsWith('#')) {
      return;
    }

    const titleMatch = line.match(/^T\s*:\s*("(?:\\.|[^"\\])*")\s*$/i);
    if (titleMatch) {
      if (title !== null) {
        throw new Error(`Quiz title is repeated on line ${lineNumber}.`);
      }
      if (currentQuestion) {
        throw new Error(`Quiz title must appear before the first question (line ${lineNumber}).`);
      }

      title = JSON.parse(titleMatch[1]).trim();
      if (!title) {
        throw new Error(`Quiz title on line ${lineNumber} cannot be empty.`);
      }
      return;
    }

    const questionMatch = line.match(/^Q\s*:\s*("(?:\\.|[^"\\])*")\s*$/i);
    if (questionMatch) {
      finishQuestion();
      currentQuestion = JSON.parse(questionMatch[1]);
      if (!currentQuestion.trim()) {
        throw new Error(`Question on line ${lineNumber} cannot be empty.`);
      }
      questionLine = lineNumber;
      choices = [];
      return;
    }

    const choiceMatch = line.match(/^([WC])\s*:\s*("(?:\\.|[^"\\])*")\s*$/i);
    if (!choiceMatch || !currentQuestion) {
      throw new Error(`Invalid quiz format on line ${lineNumber}.`);
    }

    if (choices.length >= 4) {
      throw new Error(`Question on line ${questionLine} has more than four choices.`);
    }

    const choiceText = JSON.parse(choiceMatch[2]);
    if (!choiceText.trim()) {
      throw new Error(`Choice on line ${lineNumber} cannot be empty.`);
    }

    choices.push({
      text: choiceText,
      correct: choiceMatch[1].toUpperCase() === 'C'
    });
  });

  if (title === null) {
    throw new Error('Quiz file is missing a title. Add a line such as T:"My Quiz".');
  }

  finishQuestion();
  if (questions.length === 0) {
    throw new Error('The quiz file does not contain any questions.');
  }

  return { title, questions };
};

window.loadQuizCatalog = async function () {
  const response = await fetch('quizzes/index.json', { cache: 'no-store' });
  if (!response.ok) {
    throw new Error(`Could not load quizzes/index.json (HTTP ${response.status}).`);
  }

  const files = await response.json();
  if (!Array.isArray(files) || files.some((filename) => typeof filename !== 'string')) {
    throw new Error('quizzes/index.json must contain an array of .txt filenames.');
  }

  const uniqueFiles = new Set();
  files.forEach((filename) => {
    if (!/^[^/\\]+\.txt$/i.test(filename)) {
      throw new Error(`Invalid quiz filename in quizzes/index.json: ${filename}`);
    }

    const normalizedName = filename.toLowerCase();
    if (uniqueFiles.has(normalizedName)) {
      throw new Error(`Duplicate quiz filename in quizzes/index.json: ${filename}`);
    }
    uniqueFiles.add(normalizedName);
  });

  return Promise.all(files.map(async (filename) => ({
    filename,
    ...await window.loadQuizQuestions(filename)
  })));
};

window.loadQuizQuestions = async function (filename) {
  if (typeof filename !== 'string' || !/^[^/\\]+\.txt$/i.test(filename)) {
    throw new Error('Quiz filename must be a .txt file inside the quizzes folder.');
  }

  const response = await fetch(`quizzes/${encodeURIComponent(filename)}`, { cache: 'no-store' });
  if (!response.ok) {
    throw new Error(`Could not load quizzes/${filename} (HTTP ${response.status}).`);
  }

  return window.parseQuizFile(await response.text());
};
