window.parseQuizFile = function (text) {
  const questions = [];
  let currentQuestion = null;
  let questionLine = 0;
  let currentQuestionOrder = null;
  let questionOrderMode = null;
  const questionOrders = new Set();
  let title = null;
  let questionCount = null;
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

    const indexedChoices = choices.filter((choice) => choice.order !== null);
    if (indexedChoices.length > 0 && indexedChoices.length !== choices.length) {
      throw new Error(`Choices for the question on line ${questionLine} must either all have order numbers or none.`);
    }

    if (indexedChoices.length > 0 && new Set(indexedChoices.map((choice) => choice.order)).size !== choices.length) {
      throw new Error(`Choices for the question on line ${questionLine} have duplicate order numbers.`);
    }

    const orderedChoices = indexedChoices.length > 0
      ? [...choices].sort((first, second) => first.order - second.order)
      : choices;

    questions.push({
      question: currentQuestion,
      options: orderedChoices.map((choice) => choice.text),
      answer: correctChoices[0].text,
      orderedOptions: indexedChoices.length > 0,
      order: currentQuestionOrder
    });
    choices = [];
  }

  text.split(/\r?\n/).forEach((rawLine, index) => {
    const line = rawLine.trim();
    const lineNumber = index + 1;
    if (!line || line.startsWith('#')) {
      return;
    }

    const questionCountMatch = line.match(/^q#\s*:\s*(\d+)\s*$/i);
    if (questionCountMatch) {
      if (currentQuestion) {
        throw new Error(`Question count must appear before the first question (line ${lineNumber}).`);
      }
      if (questionCount !== null) {
        throw new Error(`Question count is repeated on line ${lineNumber}.`);
      }

      questionCount = Number(questionCountMatch[1]);
      if (!Number.isSafeInteger(questionCount) || questionCount < 1) {
        throw new Error(`Question count on line ${lineNumber} must be a positive whole number.`);
      }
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

    const questionMatch = line.match(/^(\d+)?\s*Q\s*:\s*("(?:\\.|[^"\\])*")\s*$/i);
    if (questionMatch) {
      finishQuestion();
      const questionOrder = questionMatch[1] === undefined ? null : Number(questionMatch[1]);
      if (questionOrder !== null && (!Number.isSafeInteger(questionOrder) || questionOrder < 1)) {
        throw new Error(`Question order on line ${lineNumber} must be a positive whole number.`);
      }

      const hasQuestionOrder = questionOrder !== null;
      if (questionOrderMode !== null && questionOrderMode !== hasQuestionOrder) {
        throw new Error(`Questions must either all have order numbers or none (line ${lineNumber}).`);
      }
      questionOrderMode = hasQuestionOrder;
      if (hasQuestionOrder && questionOrders.has(questionOrder)) {
        throw new Error(`Question order number ${questionOrder} is repeated on line ${lineNumber}.`);
      }
      if (hasQuestionOrder) {
        questionOrders.add(questionOrder);
      }

      currentQuestion = JSON.parse(questionMatch[2]);
      if (!currentQuestion.trim()) {
        throw new Error(`Question on line ${lineNumber} cannot be empty.`);
      }
      questionLine = lineNumber;
      currentQuestionOrder = questionOrder;
      choices = [];
      return;
    }

    const choiceMatch = line.match(/^(\d+)?\s*([WC])\s*:\s*("(?:\\.|[^"\\])*")\s*$/i);
    if (!choiceMatch || !currentQuestion) {
      throw new Error(`Invalid quiz format on line ${lineNumber}.`);
    }

    if (choices.length >= 4) {
      throw new Error(`Question on line ${questionLine} has more than four choices.`);
    }

    const choiceOrder = choiceMatch[1] === undefined ? null : Number(choiceMatch[1]);
    if (choiceOrder !== null && (!Number.isSafeInteger(choiceOrder) || choiceOrder < 1)) {
      throw new Error(`Choice order on line ${lineNumber} must be a positive whole number.`);
    }

    const choiceText = JSON.parse(choiceMatch[3]);
    if (!choiceText.trim()) {
      throw new Error(`Choice on line ${lineNumber} cannot be empty.`);
    }

    choices.push({
      text: choiceText,
      correct: choiceMatch[2].toUpperCase() === 'C',
      order: choiceOrder
    });
  });

  if (title === null) {
    throw new Error('Quiz file is missing a title. Add a line such as T:"My Quiz".');
  }

  finishQuestion();
  if (questions.length === 0) {
    throw new Error('The quiz file does not contain any questions.');
  }

  if (questionOrderMode) {
    questions.sort((first, second) => first.order - second.order);
  }

  const parsedQuestions = questions.map(({ order, ...question }) => question);
  return {
    title,
    questions: parsedQuestions,
    questionCount,
    orderedQuestions: questionOrderMode === true
  };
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
