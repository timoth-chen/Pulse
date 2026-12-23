'use strict';

const { configuredVerificationDirectory } = require('../backend/src/database/verification-storage');

configuredVerificationDirectory();
require('../server');
