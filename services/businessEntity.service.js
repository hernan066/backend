const BusinessEntity = require('../models/businessEntity');
const { ClientAccount, Transaction, Negocio } = require('../models');
const BusinessEventService = require('./businessEvent.service');
const mongoose = require('mongoose');

class BusinessEntityService {
	// --- Internal Helper ---
	async _createClientAccount(entity, superUser, session = null) {
		// Verify if account already exists
		if (entity.clientAccount) return null;

		const existingAccount = await ClientAccount.findOne({
			business: entity._id,
		}).session(session);
		if (existingAccount) return existingAccount;

		const newAccount = new ClientAccount({
			business: entity._id,
			lifecycleStage: 'active_client',
			status: 'active',
			clientSince: new Date(),
			lastInteractionAt: new Date(),
			superUser,
		});

		if (session) {
			await newAccount.save({ session });
		} else {
			await newAccount.save();
		}

		return newAccount;
	}

	async createEntity(entityData) {
		const session = await mongoose.startSession();
		session.startTransaction();

		try {
			const entity = new BusinessEntity(entityData);

			// Auto-activar si nace como cliente
			if (entity.lifecycleStage === 'client') {
				entity.isClient = true;
				const account = await this._createClientAccount(
					entity,
					entityData.superUser,
					session
				);
				entity.clientAccount = account._id;
			}

			await entity.save({ session });
			await session.commitTransaction();
			session.endSession();
			return entity;
		} catch (error) {
			await session.abortTransaction();
			session.endSession();
			throw error;
		}
	}

	async getEntities({
		lifecycleStage,
		isClient,
		potentialScore,
		province,
		city,
		legalName,
		superUser,
		state = true,
		page = 1,
		limit = 20,
		sort = '-createdAt',
	}) {
		const limitNum = parseInt(limit, 10) || 20;
		const pageNum = parseInt(page, 10) || 1;
		const stateBool = state === 'true' || state === true;
		const query = { state: stateBool, superUser };

		if (lifecycleStage) query.lifecycleStage = lifecycleStage;
		if (isClient !== undefined)
			query.isClient = isClient === 'true' || isClient === true;
		if (potentialScore) query.potentialScore = parseInt(potentialScore, 10);
		if (province) query.province = province;
		if (city) query.city = city;
		if (legalName) {
			query.legalName = { $regex: legalName, $options: 'i' };
		}

		const total = await BusinessEntity.countDocuments(query);
		const entities = await BusinessEntity.find(query)
			.populate('createdBy', 'name lastName')
			.sort(sort)
			.skip((pageNum - 1) * limitNum)
			.limit(limitNum);

		return {
			entities,
			total,
			page: pageNum,
			pages: Math.ceil(total / limitNum),
		};
	}

	async getEntityById(id, superUser) {
		return await BusinessEntity.findOne({
			_id: id,
			superUser,
			state: true,
		}).populate('createdBy', 'name lastName');
	}

	async updateEntity(id, updateData, superUser) {
		const session = await mongoose.startSession();
		session.startTransaction();

		try {
			const entity = await BusinessEntity.findOne({
				_id: id,
				superUser,
			}).session(session);
			if (!entity) throw new Error('Entity not found');

			// Apply updates
			Object.assign(entity, updateData);

			// Check logic for auto-creation on update
			if (
				entity.lifecycleStage === 'client' &&
				(!entity.isClient || !entity.clientAccount)
			) {
				entity.isClient = true;
				const account = await this._createClientAccount(
					entity,
					superUser,
					session
				);
				if (account) entity.clientAccount = account._id;
			}

			await entity.save({ session });
			await session.commitTransaction();
			session.endSession();
			return entity;
		} catch (error) {
			await session.abortTransaction();
			session.endSession();
			throw error;
		}
	}

	async updateLifecycle(id, lifecycleStage, superUser, performedBy) {
		const session = await mongoose.startSession();
		session.startTransaction();

		try {
			const entity = await BusinessEntity.findOne({
				_id: id,
				superUser,
			}).session(session);
			if (!entity) throw new Error('Entity not found');

			const previousLifecycleStage = entity.lifecycleStage;
			entity.lifecycleStage = lifecycleStage;

			// Auto-create account if becoming client
			if (lifecycleStage === 'client' && !entity.clientAccount) {
				entity.isClient = true;
				const account = await this._createClientAccount(
					entity,
					superUser,
					session
				);
				entity.clientAccount = account._id;
			}

			await entity.save({ session });

			// Record transition event
			await BusinessEventService.createEvent(
				{
					businessEntity: entity._id,
					eventType: 'status_change',
					title: `Lifecycle changed to ${lifecycleStage}`,
					description: `Stage transitioned from ${previousLifecycleStage} to ${lifecycleStage}`,
					previousLifecycleStage,
					newLifecycleStage: lifecycleStage,
					performedBy,
					superUser,
					source: 'system',
				},
				session
			); // Pass session if supported by createEvent, otherwise might need refactor there too. Assuming careful usage.

			await session.commitTransaction();
			session.endSession();

			return entity;
		} catch (error) {
			await session.abortTransaction();
			session.endSession();
			throw error;
		}
	}

	async convertToClient(id, clientData, superUser, performedBy) {
		const session = await mongoose.startSession();
		session.startTransaction();

		try {
			const entity = await BusinessEntity.findOne({
				_id: id,
				superUser,
			}).session(session);
			if (!entity) throw new Error('Entity not found');

			if (entity.isClient || entity.clientAccount)
				throw new Error('Entity is already a client or has an account');

			// 1. Create ClientAccount
			const newAccount = await this._createClientAccount(
				entity,
				superUser,
				session
			);

			// 2. Update BusinessEntity
			entity.clientAccount = newAccount._id;
			entity.isClient = true;
			entity.lifecycleStage = 'client';
			await entity.save({ session });

			// 3. Create Event
			await BusinessEventService.createEvent(
				{
					businessEntity: entity._id,
					eventType: 'client_created',
					title: 'Entity converted to Client Account',
					description:
						'The business entity has been successfully converted into an active client account.',
					previousLifecycleStage: entity.lifecycleStage,
					newLifecycleStage: 'client',
					performedBy,
					superUser,
					source: 'system',
				},
				session
			);

			await session.commitTransaction();
			session.endSession();

			return {
				account: newAccount,
				businessEntity: await BusinessEntity.findById(entity._id).populate(
					'sourceNegocio'
				),
			};
		} catch (error) {
			await session.abortTransaction();
			session.endSession();
			throw error;
		}
	}

	async handleDigitalJoin({
		taxId,
		phone,
		clerkId,
		name,
		email,
		superUser,
		entityId = null,
	}) {
		// 1. Link to specific entity if ID provided
		if (entityId) {
			const entity = await BusinessEntity.findOne({
				_id: entityId,
				superUser,
			});
			if (entity) {
				entity.clerkId = clerkId;
				if (taxId) entity.taxId = taxId;
				if (phone) entity.phone = phone;
				entity.registrationSource = 'qr_link';
				return await entity.save();
			}
		}

		// 2. Check if a record already exists with this taxId
		let entity = await BusinessEntity.findOne({ taxId, superUser });

		if (entity) {
			entity.clerkId = clerkId;
			if (phone) entity.phone = phone;
			entity.registrationSource = entity.registrationSource || 'qr_link';
		} else {
			// 3. Create new "Person" entity
			entity = new BusinessEntity({
				legalName: name,
				taxId,
				phone,
				clerkId,
				contactEmail: email,
				entityType: 'person',
				registrationSource: 'auto_registration',
				lifecycleStage: 'lead',
				superUser,
				businessCategory: 'other',
			});
		}

		return await entity.save();
	}

	async toggleState(id, state, superUser) {
		return await BusinessEntity.findOneAndUpdate(
			{ _id: id, superUser },
			{ state },
			{ new: true }
		);
	}
}

module.exports = new BusinessEntityService();
