'use strict';

const { configuredVerificationDirectory } = require('../lib/verification-storage');

configuredVerificationDirectory();
require('../server');
